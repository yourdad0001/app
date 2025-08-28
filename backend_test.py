import requests
import sys
from datetime import datetime
import json

class AddressVisualizerAPITester:
    def __init__(self, base_url="https://address-to-3d.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.failed_tests = []

    def run_test(self, name, method, endpoint, expected_status, data=None, timeout=30):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}" if endpoint else f"{self.api_url}"
        headers = {'Content-Type': 'application/json'}

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=timeout)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=timeout)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    response_data = response.json()
                    print(f"   Response: {json.dumps(response_data, indent=2)[:200]}...")
                    return True, response_data
                except:
                    return True, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                print(f"   Response: {response.text[:200]}...")
                self.failed_tests.append(f"{name}: Expected {expected_status}, got {response.status_code}")
                return False, {}

        except requests.exceptions.Timeout:
            print(f"❌ Failed - Request timeout after {timeout}s")
            self.failed_tests.append(f"{name}: Request timeout")
            return False, {}
        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            self.failed_tests.append(f"{name}: {str(e)}")
            return False, {}

    def test_root_endpoint(self):
        """Test the root API endpoint"""
        return self.run_test("Root API Endpoint", "GET", "", 200)

    def test_config_endpoint(self):
        """Test the config endpoint"""
        success, response = self.run_test("Config Endpoint", "GET", "config", 200)
        if success:
            if 'google_api_key' in response and 'has_api_key' in response:
                print(f"   ✅ Config contains required fields")
                print(f"   API Key present: {response.get('has_api_key', False)}")
                return True
            else:
                print(f"   ❌ Config missing required fields")
                self.failed_tests.append("Config Endpoint: Missing required fields")
                return False
        return False

    def test_geocode_valid_addresses(self):
        """Test geocoding with valid UK addresses"""
        test_addresses = [
            "221B Baker Street, London",
            "Big Ben, London", 
            "Tower Bridge, London",
            "10 Downing Street, London"
        ]
        
        all_passed = True
        for address in test_addresses:
            success, response = self.run_test(
                f"Geocode: {address}", 
                "POST", 
                "geocode", 
                200,
                data={"address": address},
                timeout=15
            )
            
            if success:
                if (response.get('success') and 
                    'latitude' in response and 
                    'longitude' in response and 
                    'formatted_address' in response):
                    print(f"   ✅ Geocoded successfully")
                    print(f"   Coordinates: {response['latitude']}, {response['longitude']}")
                    print(f"   Formatted: {response['formatted_address']}")
                else:
                    print(f"   ❌ Invalid geocode response structure")
                    self.failed_tests.append(f"Geocode {address}: Invalid response structure")
                    all_passed = False
            else:
                all_passed = False
                
        return all_passed

    def test_geocode_invalid_address(self):
        """Test geocoding with invalid address"""
        success, response = self.run_test(
            "Geocode Invalid Address", 
            "POST", 
            "geocode", 
            200,
            data={"address": "ThisIsNotARealAddressAnywhere12345"},
            timeout=15
        )
        
        if success:
            if not response.get('success') and response.get('error'):
                print(f"   ✅ Properly handled invalid address")
                print(f"   Error message: {response['error']}")
                return True
            else:
                print(f"   ❌ Should have failed for invalid address")
                self.failed_tests.append("Invalid Address: Should have returned success=False")
                return False
        return False

    def test_geocode_empty_address(self):
        """Test geocoding with empty address"""
        success, response = self.run_test(
            "Geocode Empty Address", 
            "POST", 
            "geocode", 
            422,  # FastAPI validation error
            data={"address": ""}
        )
        return success

    def test_geocode_history(self):
        """Test geocode history endpoint"""
        return self.run_test("Geocode History", "GET", "geocode-history", 200)

    def test_status_endpoints(self):
        """Test status check endpoints"""
        # Test GET status
        get_success, _ = self.run_test("Get Status Checks", "GET", "status", 200)
        
        # Test POST status
        post_success, _ = self.run_test(
            "Create Status Check", 
            "POST", 
            "status", 
            200,
            data={"client_name": f"test_client_{datetime.now().strftime('%H%M%S')}"}
        )
        
        return get_success and post_success

def main():
    print("🚀 Starting 3D Address Visualizer API Tests")
    print("=" * 60)
    
    tester = AddressVisualizerAPITester()
    
    # Run all tests
    print("\n📡 Testing API Connectivity...")
    tester.test_root_endpoint()
    
    print("\n🔧 Testing Configuration...")
    tester.test_config_endpoint()
    
    print("\n🗺️  Testing Geocoding with Valid Addresses...")
    tester.test_geocode_valid_addresses()
    
    print("\n❌ Testing Error Handling...")
    tester.test_geocode_invalid_address()
    tester.test_geocode_empty_address()
    
    print("\n📊 Testing Additional Endpoints...")
    tester.test_geocode_history()
    tester.test_status_endpoints()
    
    # Print final results
    print("\n" + "=" * 60)
    print(f"📊 FINAL RESULTS")
    print(f"Tests passed: {tester.tests_passed}/{tester.tests_run}")
    
    if tester.failed_tests:
        print(f"\n❌ FAILED TESTS:")
        for failure in tester.failed_tests:
            print(f"   - {failure}")
    else:
        print(f"\n✅ ALL TESTS PASSED!")
    
    success_rate = (tester.tests_passed / tester.tests_run) * 100 if tester.tests_run > 0 else 0
    print(f"Success rate: {success_rate:.1f}%")
    
    return 0 if success_rate >= 80 else 1

if __name__ == "__main__":
    sys.exit(main())