from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime
import httpx


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Google API configuration
GOOGLE_API_KEY = os.environ.get('GOOGLE_API_KEY')

# Create the main app without a prefix
app = FastAPI(title="3D Address Visualizer API", version="1.0.0")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class StatusCheckCreate(BaseModel):
    client_name: str

class GeocodeRequest(BaseModel):
    address: str = Field(..., min_length=1, description="Address to geocode (cannot be empty)")

class CoordinateRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90, description="Latitude between -90 and 90")
    longitude: float = Field(..., ge=-180, le=180, description="Longitude between -180 and 180")

class GeocodeResponse(BaseModel):
    latitude: float
    longitude: float
    formatted_address: str
    success: bool
    error: Optional[str] = None

class CoordinateResponse(BaseModel):
    latitude: float
    longitude: float
    formatted_address: Optional[str] = None
    success: bool
    error: Optional[str] = None

class ImageCaptureRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    address: str
    latitude: float
    longitude: float
    timestamp: datetime = Field(default_factory=datetime.utcnow)

# Existing routes
@api_router.get("/")
async def root():
    return {"message": "3D Address Visualizer API"}

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.dict()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.dict())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]

# New geocoding routes
@api_router.post("/geocode", response_model=GeocodeResponse)
async def geocode_address(request: GeocodeRequest):
    """
    Convert address to latitude/longitude coordinates using Google Geocoding API
    """
    if not GOOGLE_API_KEY:
        raise HTTPException(status_code=500, detail="Google API key not configured")
    
    try:
        # Google Geocoding API endpoint
        url = "https://maps.googleapis.com/maps/api/geocode/json"
        params = {
            "address": request.address,
            "key": GOOGLE_API_KEY,
            "region": "uk"  # Bias results towards UK
        }
        
        async with httpx.AsyncClient() as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            
        data = response.json()
        
        if data["status"] == "OK" and data["results"]:
            result = data["results"][0]
            location = result["geometry"]["location"]
            
            geocode_response = GeocodeResponse(
                latitude=location["lat"],
                longitude=location["lng"],
                formatted_address=result["formatted_address"],
                success=True
            )
            
            # Store the geocoding result for analytics
            record = ImageCaptureRecord(
                address=request.address,
                latitude=location["lat"],
                longitude=location["lng"]
            )
            await db.geocode_history.insert_one(record.dict())
            
            return geocode_response
            
        elif data["status"] == "ZERO_RESULTS":
            return GeocodeResponse(
                latitude=0,
                longitude=0,
                formatted_address="",
                success=False,
                error="Address not found. Please check the address and try again."
            )
        else:
            return GeocodeResponse(
                latitude=0,
                longitude=0,
                formatted_address="",
                success=False,
                error=f"Geocoding failed: {data.get('status', 'Unknown error')}"
            )
            
    except httpx.RequestError as e:
        logger.error(f"Network error during geocoding: {e}")
        raise HTTPException(status_code=500, detail="Network error connecting to geocoding service")
    except Exception as e:
        logger.error(f"Unexpected error during geocoding: {e}")
        raise HTTPException(status_code=500, detail="Internal server error during geocoding")

@api_router.post("/coordinates", response_model=CoordinateResponse)
async def process_coordinates(request: CoordinateRequest):
    """
    Process direct latitude/longitude coordinates and optionally reverse geocode
    """
    try:
        # Validate coordinates are reasonable (basic sanity check)
        if abs(request.latitude) > 90 or abs(request.longitude) > 180:
            return CoordinateResponse(
                latitude=request.latitude,
                longitude=request.longitude,
                success=False,
                error="Invalid coordinates: Latitude must be between -90 and 90, longitude between -180 and 180"
            )
        
        # Optional: Reverse geocode to get address (if API quota allows)
        formatted_address = None
        if GOOGLE_API_KEY:
            try:
                url = "https://maps.googleapis.com/maps/api/geocode/json"
                params = {
                    "latlng": f"{request.latitude},{request.longitude}",
                    "key": GOOGLE_API_KEY
                }
                
                async with httpx.AsyncClient() as client:
                    response = await client.get(url, params=params, timeout=10.0)
                    if response.status_code == 200:
                        data = response.json()
                        if data["status"] == "OK" and data["results"]:
                            formatted_address = data["results"][0]["formatted_address"]
            except Exception as e:
                logger.warning(f"Reverse geocoding failed: {e}")
                # Continue without address - not critical
        
        # Store the coordinate lookup for analytics
        record = ImageCaptureRecord(
            address=formatted_address or f"Coordinates: {request.latitude}, {request.longitude}",
            latitude=request.latitude,
            longitude=request.longitude
        )
        await db.geocode_history.insert_one(record.dict())
        
        return CoordinateResponse(
            latitude=request.latitude,
            longitude=request.longitude,
            formatted_address=formatted_address,
            success=True
        )
        
    except Exception as e:
        logger.error(f"Error processing coordinates: {e}")
        return CoordinateResponse(
            latitude=request.latitude,
            longitude=request.longitude,
            success=False,
            error="Internal server error processing coordinates"
        )

@api_router.get("/geocode-history", response_model=List[ImageCaptureRecord])
async def get_geocode_history():
    """
    Get history of geocoded addresses
    """
    history = await db.geocode_history.find().sort("timestamp", -1).limit(50).to_list(50)
    return [ImageCaptureRecord(**record) for record in history]

@api_router.get("/config")
async def get_config():
    """
    Get configuration for frontend (API key for CesiumJS)
    """
    return {
        "google_api_key": GOOGLE_API_KEY,
        "has_api_key": bool(GOOGLE_API_KEY)
    }

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()