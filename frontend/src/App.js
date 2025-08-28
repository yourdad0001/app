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
  const [zoomLevel, setZoomLevel] = useState('medium'); // 'close', 'medium', 'far'
  
  // Cesium refs
  const cesiumContainerRef = useRef(null);
  const viewerRef = useRef(null);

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
    if (!address.trim()) {
      setError('Please enter an address');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      // Geocode the address
      const response = await axios.post(`${API}/geocode`, {
        address: address.trim()
      });

      if (response.data.success) {
        setGeocodeResult(response.data);
        setSuccess(`Found: ${response.data.formatted_address}`);
        
        // Initialize or update 3D visualization
        await initialize3DVisualization(response.data);
      } else {
        setError(response.data.error || 'Failed to geocode address');
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to process address');
    } finally {
      setLoading(false);
    }
  };

  const initialize3DVisualization = async (geocodeData) => {
    if (!apiKey) {
      setError('Google API key not available');
      return;
    }

    try {
      // Destroy existing viewer if it exists
      if (viewerRef.current) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }

      // Configure Cesium
      Cesium.Ion.defaultAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJqdGkiOiI2YTY5NGYxZC0wZjgzLTQ4YmUtODU0OC0zMmU3NGJlYzI1NDYiLCJpZCI6MjcxMjA1LCJpYXQiOjE3MzUzOTUzNTF9.LueqnZG2KaVlrELgqKluv5Q9dNHzGlAXesF5lYBObrM';

      // Create new viewer
      const viewer = new Cesium.Viewer(cesiumContainerRef.current, {
        imageryProvider: false,
        baseLayerPicker: false,
        requestRenderMode: true,
        globe: false,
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

      try {
        // Create Google Photorealistic 3D Tileset
        const tileset = await Cesium.createGooglePhotorealistic3DTileset({
          key: apiKey
        });
        viewer.scene.primitives.add(tileset);

        // Position camera based on geocoded coordinates
        const { latitude, longitude } = geocodeData;
        const height = 500; // Height in meters above ground

        // Fly to the location
        await viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(longitude, latitude, height),
          orientation: {
            heading: Cesium.Math.toRadians(0.0), // North
            pitch: Cesium.Math.toRadians(-45.0), // 45 degree tilt
            roll: 0.0,
          },
          duration: 3.0 // 3 second flight
        });

        setSuccess(`3D visualization loaded for: ${geocodeData.formatted_address}`);

      } catch (tilesetError) {
        console.error('Failed to load 3D tileset:', tilesetError);
        setError('Failed to load 3D tiles. Please check your Google API key permissions.');
      }

    } catch (viewerError) {
      console.error('Failed to initialize Cesium viewer:', viewerError);
      setError('Failed to initialize 3D viewer');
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
      
      // Create download link
      const link = document.createElement('a');
      link.href = image;
      link.download = `3d-address-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      setSuccess('Image captured and downloaded successfully!');
    } catch (err) {
      console.error('Failed to capture image:', err);
      setError('Failed to capture image');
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
            3D Address Visualizer
          </h1>
          <p className="text-lg text-gray-600">
            Enter a UK address to generate a stunning 3D visualization
          </p>
        </div>

        {/* Address Input Form */}
        <div className="bg-white rounded-lg shadow-lg p-6 mb-8 max-w-2xl mx-auto">
          <form onSubmit={handleSubmit} className="space-y-4">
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
            
            <div className="flex gap-4">
              <button
                type="submit"
                disabled={loading || !address.trim()}
                className="flex-1 bg-blue-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? 'Processing...' : 'Generate 3D View'}
              </button>
              
              {geocodeResult && (
                <button
                  type="button"
                  onClick={captureImage}
                  className="bg-green-600 text-white py-3 px-6 rounded-lg font-medium hover:bg-green-700 transition-colors"
                >
                  Capture Image
                </button>
              )}
            </div>
          </form>

          {/* Status Messages */}
          {error && (
            <div className="mt-4 p-3 bg-red-100 border border-red-300 rounded-lg text-red-700">
              {error}
            </div>
          )}
          
          {success && (
            <div className="mt-4 p-3 bg-green-100 border border-green-300 rounded-lg text-green-700">
              {success}
            </div>
          )}
        </div>

        {/* 3D Visualization Container */}
        {geocodeResult && (
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-2xl font-bold text-gray-800 mb-4">3D Visualization</h2>
            <div 
              ref={cesiumContainerRef}
              className="w-full h-96 rounded-lg overflow-hidden border border-gray-300"
              style={{ height: '600px' }}
            />
            
            <div className="mt-4 p-4 bg-gray-50 rounded-lg">
              <h3 className="font-semibold text-gray-700 mb-2">Location Details:</h3>
              <p className="text-gray-600">
                <strong>Address:</strong> {geocodeResult.formatted_address}
              </p>
              <p className="text-gray-600">
                <strong>Coordinates:</strong> {geocodeResult.latitude.toFixed(6)}, {geocodeResult.longitude.toFixed(6)}
              </p>
            </div>
          </div>
        )}

        {/* Instructions */}
        <div className="mt-8 bg-white rounded-lg shadow-lg p-6 max-w-2xl mx-auto">
          <h3 className="text-xl font-bold text-gray-800 mb-4">How to Use</h3>
          <ol className="list-decimal list-inside space-y-2 text-gray-600">
            <li>Enter a UK address in the input field above</li>
            <li>Click "Generate 3D View" to visualize the location</li>
            <li>Use mouse controls to navigate the 3D scene:</li>
            <ul className="list-disc list-inside ml-6 mt-2 space-y-1">
              <li>Left click + drag: Rotate view</li>
              <li>Right click + drag: Pan</li>
              <li>Mouse wheel: Zoom in/out</li>
            </ul>
            <li>Click "Capture Image" to download a PNG of the current view</li>
          </ol>
        </div>
      </div>
    </div>
  );
}

export default App;