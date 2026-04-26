/**
 * Test Data Generators
 * Generates realistic test datasets for load testing
 */

import * as fs from 'fs';
import * as path from 'path';

interface Location {
  latitude: number;
  longitude: number;
  name?: string;
}

interface User {
  id: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  role: 'rider' | 'driver';
}

interface Driver extends User {
  vehicleInfo: {
    make: string;
    model: string;
    year: number;
    color: string;
    licensePlate: string;
    vehicleType: string;
  };
  currentLocation: Location;
  isAvailable: boolean;
  rating: number;
  totalRides: number;
}

// San Francisco neighborhoods with realistic coordinates
const SF_LOCATIONS: Location[] = [
  { latitude: 37.7749, longitude: -122.4194, name: 'Downtown SF' },
  { latitude: 37.8044, longitude: -122.2712, name: 'Oakland' },
  { latitude: 37.7955, longitude: -122.3937, name: 'Emeryville' },
  { latitude: 37.7900, longitude: -122.4161, name: 'Financial District' },
  { latitude: 37.7989, longitude: -122.4085, name: 'North Beach' },
  { latitude: 37.7694, longitude: -122.4862, name: 'Sunset District' },
  { latitude: 37.7558, longitude: -122.4449, name: 'Mission District' },
  { latitude: 37.7599, longitude: -122.4148, name: 'Potrero Hill' },
  { latitude: 37.8024, longitude: -122.4058, name: 'Russian Hill' },
  { latitude: 37.7648, longitude: -122.4316, name: 'Castro' },
];

// Common first names
const FIRST_NAMES = [
  'James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda',
  'William', 'Elizabeth', 'David', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica',
  'Thomas', 'Sarah', 'Charles', 'Karen', 'Christopher', 'Nancy', 'Daniel', 'Lisa',
  'Matthew', 'Betty', 'Anthony', 'Margaret', 'Mark', 'Sandra', 'Donald', 'Ashley',
];

// Common last names
const LAST_NAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis',
  'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson',
  'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson',
  'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson', 'Walker',
];

// Vehicle data
const VEHICLE_MAKES = ['Toyota', 'Honda', 'Ford', 'Chevrolet', 'Nissan', 'Tesla', 'BMW', 'Mercedes-Benz', 'Audi', 'Hyundai'];
const VEHICLE_MODELS = {
  Toyota: ['Camry', 'Corolla', 'Prius', 'RAV4', 'Highlander'],
  Honda: ['Accord', 'Civic', 'CR-V', 'Pilot', 'Odyssey'],
  Ford: ['F-150', 'Escape', 'Explorer', 'Mustang', 'Fusion'],
  Chevrolet: ['Silverado', 'Equinox', 'Malibu', 'Tahoe', 'Traverse'],
  Nissan: ['Altima', 'Sentra', 'Rogue', 'Pathfinder', 'Maxima'],
  Tesla: ['Model 3', 'Model S', 'Model X', 'Model Y'],
  BMW: ['3 Series', '5 Series', 'X3', 'X5', 'X7'],
  'Mercedes-Benz': ['C-Class', 'E-Class', 'GLC', 'GLE', 'S-Class'],
  Audi: ['A4', 'A6', 'Q5', 'Q7', 'Q8'],
  Hyundai: ['Elantra', 'Sonata', 'Tucson', 'Santa Fe', 'Palisade'],
};
const VEHICLE_COLORS = ['Black', 'White', 'Silver', 'Gray', 'Blue', 'Red', 'Green', 'Brown'];
const VEHICLE_TYPES = ['economy', 'comfort', 'premium', 'xl'];

/**
 * Generate random number in range
 */
function randomNumber(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

/**
 * Pick random item from array
 */
function randomItem<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

/**
 * Generate UUID
 */
function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Generate realistic phone number
 */
function generatePhoneNumber(): string {
  const areaCode = Math.floor(randomNumber(200, 999));
  const prefix = Math.floor(randomNumber(200, 999));
  const lineNumber = Math.floor(randomNumber(1000, 9999));
  return `+1${areaCode}${prefix}${lineNumber}`;
}

/**
 * Generate license plate
 */
function generateLicensePlate(): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';

  let plate = '';
  for (let i = 0; i < 3; i++) {
    plate += letters.charAt(Math.floor(Math.random() * letters.length));
  }
  for (let i = 0; i < 4; i++) {
    plate += numbers.charAt(Math.floor(Math.random() * numbers.length));
  }

  return plate;
}

/**
 * Generate user
 */
function generateUser(index: number, role: 'rider' | 'driver' = 'rider'): User {
  const firstName = randomItem(FIRST_NAMES);
  const lastName = randomItem(LAST_NAMES);

  return {
    id: generateUUID(),
    email: `${role}${index}_${firstName.toLowerCase()}.${lastName.toLowerCase()}@rideflow-test.com`,
    password: 'Test@123456',
    firstName,
    lastName,
    phoneNumber: generatePhoneNumber(),
    role,
  };
}

/**
 * Generate driver with vehicle info
 */
function generateDriver(index: number): Driver {
  const user = generateUser(index, 'driver') as Driver;
  const make = randomItem(VEHICLE_MAKES);
  const models = VEHICLE_MODELS[make as keyof typeof VEHICLE_MODELS];

  user.vehicleInfo = {
    make,
    model: randomItem(models),
    year: Math.floor(randomNumber(2018, 2024)),
    color: randomItem(VEHICLE_COLORS),
    licensePlate: generateLicensePlate(),
    vehicleType: randomItem(VEHICLE_TYPES),
  };

  user.currentLocation = randomItem(SF_LOCATIONS);
  user.isAvailable = Math.random() > 0.3; // 70% available
  user.rating = randomNumber(4.5, 5.0);
  user.totalRides = Math.floor(randomNumber(100, 5000));

  return user;
}

/**
 * Generate location with slight variance
 */
function generateLocationNear(base: Location, radiusMiles: number = 5): Location {
  // Convert miles to degrees (approximate)
  const radiusDegrees = radiusMiles / 69;

  return {
    latitude: base.latitude + (Math.random() * 2 - 1) * radiusDegrees,
    longitude: base.longitude + (Math.random() * 2 - 1) * radiusDegrees,
  };
}

/**
 * Generate test users dataset
 */
export function generateUsersDataset(count: number): User[] {
  const users: User[] = [];

  for (let i = 0; i < count; i++) {
    users.push(generateUser(i, 'rider'));
  }

  return users;
}

/**
 * Generate test drivers dataset
 */
export function generateDriversDataset(count: number): Driver[] {
  const drivers: Driver[] = [];

  for (let i = 0; i < count; i++) {
    drivers.push(generateDriver(i));
  }

  return drivers;
}

/**
 * Generate geographic data for realistic ride requests
 */
export function generateGeoDataset() {
  const geoData = {
    locations: SF_LOCATIONS,
    popularRoutes: [] as Array<{ from: Location; to: Location; name: string }>,
    peakHourLocations: [] as Location[],
  };

  // Generate popular routes
  for (let i = 0; i < SF_LOCATIONS.length; i++) {
    for (let j = 0; j < SF_LOCATIONS.length; j++) {
      if (i !== j) {
        geoData.popularRoutes.push({
          from: SF_LOCATIONS[i],
          to: SF_LOCATIONS[j],
          name: `${SF_LOCATIONS[i].name} to ${SF_LOCATIONS[j].name}`,
        });
      }
    }
  }

  // Peak hour locations (downtown, financial district)
  geoData.peakHourLocations = [
    SF_LOCATIONS[0], // Downtown SF
    SF_LOCATIONS[3], // Financial District
    SF_LOCATIONS[1], // Oakland
  ];

  return geoData;
}

/**
 * Save dataset to file
 */
function saveDataset(filename: string, data: any): void {
  const seedsDir = path.join(__dirname, 'seeds');

  if (!fs.existsSync(seedsDir)) {
    fs.mkdirSync(seedsDir, { recursive: true });
  }

  const filePath = path.join(seedsDir, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  console.log(`Generated ${filePath}`);
}

/**
 * Main generation function
 */
export function generateAllDatasets() {
  console.log('Generating test datasets...');

  // Generate users
  const users = generateUsersDataset(1000);
  saveDataset('users.json', users);

  // Generate drivers
  const drivers = generateDriversDataset(500);
  saveDataset('drivers.json', drivers);

  // Generate geo data
  const geoData = generateGeoDataset();
  saveDataset('geo-data.json', geoData);

  console.log('All datasets generated successfully!');
  console.log(`- ${users.length} users`);
  console.log(`- ${drivers.length} drivers`);
  console.log(`- ${geoData.popularRoutes.length} popular routes`);
}

// Run if called directly
if (require.main === module) {
  generateAllDatasets();
}
