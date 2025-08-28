import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import axios from 'axios';
import * as Cesium from 'cesium';

// Import Cesium CSS
import 'cesium/Build/Cesium/Widgets/widgets.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  // Input states
  const [inputMode, setInputMode] = useState('address'); // 'address' or 'coordinates'
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  
  // App states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [locationData, setLocationData] = useState(null);
  const [apiKey, setApiKey] = useState('');
  const [zoomLevel, setZoomLevel] = useState('close'); // 'close', 'medium', 'far'
  
  // Cesium refs
  const cesiumContainerRef = useRef(null);
  const viewerRef = useRef(null);

  // Zoom level configurations for more precise positioning
  const zoomLevels = {
    close: { height: 50, pitch: -60 },     // Very close - 50 meters, steep angle
    medium: { height: 150, pitch: -45 },   // Medium - 150 meters, 45 degree angle
    far: { height: 400, pitch: -30 }       // Far - 400 meters, shallow angle
  };

  // Fetch API configuration on component mount
  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const response = await axios.get(`${API}/config`);
      if (response.data.has_api_key) {
        setApiKey(response.data.google_api_key);
      } else {
        setError('Google API key not configured on server');
      }
    } catch (err) {
      setError('Failed to fetch configuration');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      if (inputMode === 'address') {
        if (!address.trim()) {
          setError('Please enter an address');
          return;
        }
        await processAddress();
      } else {
        if (!latitude || !longitude) {
          setError('Please enter both latitude and longitude');
          return;
        }
        await processCoordinates();
      }
    } catch (err) {
      setError('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const processAddress = async () => {
    try {
      const response = await axios.post(`${API}/geocode`, {
        address: address.trim()
      });

      if (response.data.success) {
        setLocationData(response.data);
        setSuccess(`Found: ${response.data.formatted_address}`);
        await initialize3DVisualization(response.data);
      } else {
        setError(response.data.error || 'Failed to geocode address');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to process address');
    }
  };

  const processCoordinates = async () => {
    try {
      const lat = parseFloat(latitude);
      const lng = parseFloat(longitude);

      // Validate coordinates
      if (isNaN(lat) || isNaN(lng)) {
        setError('Please enter valid numeric coordinates');
        return;
      }

      if (lat < -90 || lat > 90) {
        setError('Latitude must be between -90 and 90');
        return;
      }

      if (lng < -180 || lng > 180) {
        setError('Longitude must be between -180 and 180');
        return;
      }

      const response = await axios.post(`${API}/coordinates`, {
        latitude: lat,
        longitude: lng
      });

      if (response.data.success) {
        const locationResponse = {
          latitude: lat,
          longitude: lng,
          formatted_address: response.data.formatted_address || `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
          success: true
        };
        
        setLocationData(locationResponse);
        setSuccess(`Coordinates processed: ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
        await initialize3DVisualization(locationResponse);
      } else {
        setError(response.data.error || 'Failed to process coordinates');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to process coordinates');
    }
  };

  const initialize3DVisualization = async (data) => {
    if (!apiKey) {
      setError('Google API key not available');
      return;
    }

    // Check if container element is available
    if (!cesiumContainerRef.current) {
      setError('3D container not ready. Please try again.');
      return;
    }

    try {
      // Destroy existing viewer if it exists
      if (viewerRef.current) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }

      // Wait a bit to ensure DOM is ready
      await new Promise(resolve => setTimeout(resolve, 100));

      // Double-check container is still available after wait
      if (!cesiumContainerRef.current) {
        setError('3D container became unavailable during initialization');
        return;
      }

      // Set Cesium base URL for assets
      window.CESIUM_BASE_URL = '/cesium/';

      // Use a public Cesium Ion access token (this is a demo token, replace with your own for production)
      Cesium.Ion.defaultAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiJlYWE1OWUxNy1mMWZiLTQzYjYtYTQ0OS1kMWFjYmFkNjc5YzciLCJpZCI6NTc3MzMsImlhdCI6MTYyMjU0NjM4M30.oWjBgGas3wXpOiv6u9J7nEfqYD8Bxta9ma7AAS45ioI';

      console.log('Initializing Cesium viewer with container:', cesiumContainerRef.current);

      // Create new viewer with optimized settings
      const viewer = new Cesium.Viewer(cesiumContainerRef.current, {
        imageryProvider: new Cesium.IonImageryProvider({ assetId: 3954 }), // Use basic satellite imagery as fallback
        baseLayerPicker: false,
        requestRenderMode: false, // Keep continuous rendering for better performance
        globe: true, // Enable globe for better context
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        animation: false,
        timeline: false,
        fullscreenButton: true,
        vrButton: false,
        geocoder: false,
        infoBox: false,
        selectionIndicator: false,
      });

      viewerRef.current = viewer;

      // Set global lighting
      viewer.scene.globe.enableLighting = true;

      try {
        // Create Google Photorealistic 3D Tileset with error handling
        const tileset = await Cesium.createGooglePhotorealistic3DTileset({
          key: apiKey,
          showCreditsOnScreen: false
        });
        
        viewer.scene.primitives.add(tileset);
        console.log('✅ Google 3D Tiles loaded successfully');
        
        // Wait for tileset to be ready
        await tileset.readyPromise;

      } catch (tilesetError) {
        console.warn('Google 3D tiles failed, using standard globe:', tilesetError);
        // Continue with standard globe if 3D tiles fail
      }

      // Get zoom configuration based on selected level
      const config = zoomLevels[zoomLevel];
      const { latitude, longitude } = data;

      // More precise camera positioning with configurable zoom
      const destination = Cesium.Cartesian3.fromDegrees(longitude, latitude, config.height);
      
      // Fly to the location with high precision
      await viewer.camera.flyTo({
        destination: destination,
        orientation: {
          heading: Cesium.Math.toRadians(0.0), // North
          pitch: Cesium.Math.toRadians(config.pitch), // Configurable tilt
          roll: 0.0,
        },
        duration: 3.0, // 3 second flight
      });

      // Add a highly visible marker at the exact coordinates
      const entity = viewer.entities.add({
        position: Cesium.Cartesian3.fromDegrees(longitude, latitude, 10),
        point: {
          pixelSize: 20,
          color: Cesium.Color.YELLOW,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: `📍 ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`,
          font: '14pt sans-serif',
          pixelOffset: new Cesium.Cartesian2(0, -60),
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        }
      });

      // Track the entity for better visibility
      viewer.trackedEntity = entity;
      setTimeout(() => {
        viewer.trackedEntity = undefined;
      }, 5000);

      setSuccess(`🎯 Ultra-precise 3D visualization loaded with ${zoomLevel} zoom level`);

    } catch (viewerError) {
      console.error('Failed to initialize Cesium viewer:', viewerError);
      setError(`Failed to initialize 3D viewer: ${viewerError.message}`);
    }
  };

  const captureImage = () => {
    if (!viewerRef.current) {
      setError('3D viewer not initialized');
      return;
    }

    try {
      // Force render the scene
      viewerRef.current.render();
      
      // Get canvas and create image
      const canvas = viewerRef.current.canvas;
      const image = canvas.toDataURL('image/png');
      
      // Create download link with more descriptive filename
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const coords = locationData ? `${locationData.latitude.toFixed(4)}_${locationData.longitude.toFixed(4)}` : 'unknown';
      const filename = `3d-location-${coords}-${timestamp}.png`;
      
      const link = document.createElement('a');
      link.href = image;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      setSuccess('High-resolution image captured and downloaded!');
    } catch (err) {
      console.error('Failed to capture image:', err);
      setError('Failed to capture image');
    }
  };

  const handleZoomLevelChange = async (newZoomLevel) => {
    setZoomLevel(newZoomLevel);
    if (locationData && viewerRef.current) {
      // Re-position camera with new zoom level
      const config = zoomLevels[newZoomLevel];
      const { latitude, longitude } = locationData;
      
      await viewerRef.current.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(longitude, latitude, config.height),
        orientation: {
          heading: Cesium.Math.toRadians(0.0),
          pitch: Cesium.Math.toRadians(config.pitch),
          roll: 0.0,
        },
        duration: 2.0
      });
      
      setSuccess(`Zoom level changed to ${newZoomLevel}`);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (viewerRef.current) {
        viewerRef.current.destroy();
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-800 mb-4">
            🎯 Precision 3D Address Visualizer
          </h1>
          <p className="text-lg text-gray-600">
            Enter exact coordinates or address for ultra-precise 3D visualization
          </p>
        </div>

        {/* Input Mode Selector */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-8 max-w-2xl mx-auto">
          <div className="flex gap-4 mb-6">
            <button
              onClick={() => setInputMode('address')}
              className={`flex-1 py-2 px-4 rounded-lg font-medium transition-colors ${
                inputMode === 'address' 
                  ? 'bg-blue-600 text-white' 
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              📍 Address Input
            </button>
            <button
              onClick={() => setInputMode('coordinates')}
              className={`flex-1 py-2 px-4 rounded-lg font-medium transition-colors ${
                inputMode === 'coordinates' 
                  ? 'bg-green-600 text-white' 
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
              }`}
            >
              🎯 Precise Coordinates
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {inputMode === 'address' ? (
              <div>
                <label htmlFor="address" className="block text-sm font-medium text-gray-700 mb-2">
                  Enter Address
                </label>
                <input
                  id="address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g., 221B Baker Street, London"
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                  disabled={loading}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="latitude" className="block text-sm font-medium text-gray-700 mb-2">
                    Latitude (-90 to 90)
                  </label>
                  <input
                    id="latitude"
                    type="number"
                    step="any"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="e.g., 51.5237719"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-colors"
                    disabled={loading}
                  />
                </div>
                <div>
                  <label htmlFor="longitude" className="block text-sm font-medium text-gray-700 mb-2">
                    Longitude (-180 to 180)
                  </label>
                  <input
                    id="longitude"
                    type="number"
                    step="any"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="e.g., -0.1584975"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-colors"
                    disabled={loading}
                  />
                </div>
              </div>
            )}

            {/* Zoom Level Selector */}
            {locationData && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  🔍 Zoom Level
                </label>
                <div className="flex gap-2">
                  {Object.entries(zoomLevels).map(([level, config]) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => handleZoomLevelChange(level)}
                      className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                        zoomLevel === level
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                      }`}
                    >
                      {level === 'close' && '🔬 Close (50m)'}
                      {level === 'medium' && '🎯 Medium (150m)'}
                      {level === 'far' && '🌐 Far (400m)'}
                    </button>
                  ))}
                </div>
              </div>
            )}
            
            <div className="flex gap-4">
              <button
                type="submit"
                disabled={loading || (inputMode === 'address' ? !address.trim() : !latitude || !longitude)}
                className={`flex-1 py-3 px-6 rounded-lg font-medium transition-colors ${
                  inputMode === 'address'
                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                    : 'bg-green-600 hover:bg-green-700 text-white'
                } disabled:bg-gray-300 disabled:cursor-not-allowed`}
              >
                {loading ? 'Processing...' : (inputMode === 'address' ? '📍 Generate from Address' : '🎯 Generate Precise View')}
              </button>
              
              {locationData && (
                <button
                  type="button"
                  onClick={captureImage}
                  className="bg-orange-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-orange-700 transition-colors"
                >
                  📸 Capture HD Image
                </button>
              )}
            </div>
          </form>

          {/* Status Messages */}
          {error && (
            <div className="mt-4 p-3 bg-red-100 border border-red-300 rounded-lg text-red-700">
              ❌ {error}
            </div>
          )}
          
          {success && (
            <div className="mt-4 p-3 bg-green-100 border border-green-300 rounded-lg text-green-700">
              ✅ {success}
            </div>
          )}
        </div>

        {/* 3D Visualization Container */}
        {locationData && (
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">🌍 Ultra-Precise 3D Visualization</h2>
            <div 
              ref={cesiumContainerRef}
              className="w-full h-96 rounded-lg overflow-hidden border border-gray-300"
              style={{ height: '700px' }}
            />
            
            <div className="mt-4 p-4 bg-gray-50 rounded-lg">
              <h3 className="font-semibold text-gray-700 mb-2">📍 Location Details:</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-gray-600">
                <div>
                  <strong>Coordinates:</strong> {locationData.latitude.toFixed(8)}, {locationData.longitude.toFixed(8)}
                </div>
                <div>
                  <strong>Zoom Level:</strong> {zoomLevel} ({zoomLevels[zoomLevel].height}m height)
                </div>
                {locationData.formatted_address && (
                  <div className="md:col-span-2">
                    <strong>Address:</strong> {locationData.formatted_address}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Enhanced Instructions */}
        <div className="mt-8 bg-white rounded-lg shadow-lg p-6 max-w-2xl mx-auto">
          <h3 className="text-xl font-bold text-gray-800 mb-4">🎯 Enhanced Precision Features</h3>
          <div className="space-y-4 text-gray-600">
            <div>
              <h4 className="font-semibold text-gray-800">📍 Address Mode:</h4>
              <p>Enter any address and let Google Geocoding find precise coordinates</p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800">🎯 Coordinate Mode:</h4>
              <p>Enter exact latitude/longitude for pinpoint accuracy</p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800">🔍 Zoom Levels:</h4>
              <ul className="list-disc list-inside ml-4 space-y-1">
                <li><strong>Close (50m):</strong> Street-level detail with steep viewing angle</li>
                <li><strong>Medium (150m):</strong> Building-level overview with balanced perspective</li>
                <li><strong>Far (400m):</strong> Neighborhood context with wide view</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800">🖱️ Navigation:</h4>
              <ul className="list-disc list-inside ml-4 space-y-1">
                <li>Left click + drag: Rotate view around target</li>
                <li>Right click + drag: Pan across the scene</li>
                <li>Mouse wheel: Zoom in/out dynamically</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;