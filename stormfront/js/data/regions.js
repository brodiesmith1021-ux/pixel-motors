// The six playable regions. Each region is a fictionalised slice of real US geography:
// its highway follows a real-world corridor (lat/lon waypoints), so a storm on the national
// radar maps onto an exact point along the road you drive.

export const REGIONS = [
  {
    id: 'plains', name: 'Great Plains', short: 'Plains', state: 'Oklahoma · Kansas',
    desc: 'Wide open fields, grain elevators and the most famous supercells on Earth.',
    unlockRep: 0, travelCost: 0,
    highway: 'I-35',
    // Oklahoma City -> Kansas City along I-35
    route: [[35.47, -97.52], [35.88, -97.43], [36.29, -97.29], [36.80, -97.28], [37.27, -97.40], [37.69, -97.34], [37.82, -96.86], [38.40, -96.18], [38.62, -95.27], [39.10, -94.58]],
    hq: 0.36, // fraction of route where the home garage sits (near Wichita)
    towns: [
      { at: 0.02, name: 'Prairie Gate', size: 3 }, { at: 0.11, name: 'Guthrie Bend', size: 1 }, { at: 0.2, name: 'Chelsea', size: 2 },
      { at: 0.29, name: 'Blackwell Flats', size: 1 }, { at: 0.36, name: 'Red Prairie', size: 2, hq: true }, { at: 0.47, name: 'Wichita Falls Jct', size: 3 },
      { at: 0.58, name: 'El Dorado Springs', size: 1 }, { at: 0.7, name: 'Emporia Mills', size: 2 }, { at: 0.83, name: 'Ottawa Crossing', size: 1 }, { at: 0.97, name: 'Kaw City', size: 3 },
    ],
    rivers: [0.08, 0.33, 0.64, 0.9],
    stations: [0.15, 0.52, 0.77],
    biome: 'plains',
    climate: { spring: { supercell: 5, multicell: 3, squall: 3, thunderstorm: 3 }, summer: { thunderstorm: 4, multicell: 3, supercell: 2, squall: 2, heat: 2 }, fall: { thunderstorm: 2, squall: 2, supercell: 1, fog: 1 }, winter: { snow: 3, blizzard: 2, fog: 1 } },
  },
  {
    id: 'texas', name: 'Texas Panhandle & Rolling Plains', short: 'Texas', state: 'Texas',
    desc: 'Drylines, mesquite and pumpjacks. Explosive storms along the Caprock.',
    unlockRep: 600, travelCost: 1200,
    highway: 'US-84 / I-20',
    route: [[33.58, -101.85], [33.19, -101.38], [32.72, -100.92], [32.47, -100.40], [32.45, -99.73], [32.39, -98.98], [32.76, -97.80], [32.75, -97.33], [32.78, -96.80]],
    hq: 0.05,
    towns: [
      { at: 0.03, name: 'Caprock City', size: 3 }, { at: 0.13, name: 'Post Oak', size: 1 }, { at: 0.25, name: 'Snyder Wells', size: 2 }, { at: 0.36, name: 'Sweetwater', size: 2 },
      { at: 0.48, name: 'Abilene Junction', size: 3 }, { at: 0.61, name: 'Cisco Gap', size: 1 }, { at: 0.77, name: 'Weatherford', size: 2 }, { at: 0.9, name: 'Fort Bluebonnet', size: 3 },
    ],
    rivers: [0.3, 0.56, 0.85],
    stations: [0.2, 0.44, 0.7],
    biome: 'texas',
    climate: { spring: { supercell: 5, multicell: 3, thunderstorm: 2, squall: 2 }, summer: { thunderstorm: 3, heat: 4, multicell: 2 }, fall: { thunderstorm: 2, squall: 2, supercell: 2 }, winter: { fog: 2, squall: 1, snow: 1 } },
  },
  {
    id: 'gulf', name: 'Gulf Coast', short: 'Gulf', state: 'Texas · Louisiana',
    desc: 'Bayous, refineries and long bridges. Tropical systems make landfall here.',
    unlockRep: 1500, travelCost: 2400,
    highway: 'I-10',
    route: [[29.76, -95.37], [29.74, -94.98], [30.08, -94.13], [30.23, -93.22], [30.22, -92.02], [30.45, -91.15], [29.95, -90.07]],
    hq: 0.05,
    towns: [
      { at: 0.03, name: 'Bayou City', size: 3 }, { at: 0.12, name: 'Baytown Ferry', size: 2 }, { at: 0.26, name: 'Beaumont', size: 2 }, { at: 0.4, name: 'Lake Charles', size: 2 },
      { at: 0.58, name: 'Lafourche', size: 1 }, { at: 0.72, name: 'Baton Rouge', size: 3 }, { at: 0.95, name: 'Crescent City', size: 3 },
    ],
    rivers: [0.08, 0.2, 0.33, 0.5, 0.66, 0.8, 0.88],
    stations: [0.17, 0.46, 0.84],
    biome: 'gulf',
    climate: { spring: { squall: 3, multicell: 3, supercell: 2, fog: 2 }, summer: { thunderstorm: 5, tropical: 2, hurricane: 1, heat: 2 }, fall: { tropical: 2, hurricane: 2, thunderstorm: 2, squall: 2 }, winter: { fog: 3, squall: 2 } },
  },
  {
    id: 'mountain', name: 'Front Range', short: 'Mountains', state: 'Wyoming · Colorado',
    desc: 'Where the Rockies meet the plains. Hail giants, landspouts and upslope blizzards.',
    unlockRep: 2500, travelCost: 3200,
    highway: 'I-25',
    route: [[41.14, -104.82], [40.59, -105.08], [40.01, -105.27], [39.74, -104.99], [39.37, -104.86], [38.83, -104.82], [38.25, -104.61]],
    hq: 0.5,
    towns: [
      { at: 0.03, name: 'Cheyenne', size: 2 }, { at: 0.2, name: 'Fort Collins', size: 2 }, { at: 0.38, name: 'Boulder Creek', size: 2 }, { at: 0.5, name: 'Mile High', size: 3 },
      { at: 0.63, name: 'Castle Rock', size: 1 }, { at: 0.8, name: 'Springs', size: 3 }, { at: 0.96, name: 'Pueblo', size: 2 },
    ],
    rivers: [0.12, 0.44, 0.72, 0.92],
    stations: [0.1, 0.56, 0.86],
    biome: 'mountain',
    climate: { spring: { supercell: 2, thunderstorm: 2, snow: 2, blizzard: 1 }, summer: { thunderstorm: 5, multicell: 3, supercell: 2 }, fall: { thunderstorm: 1, snow: 2, fog: 1 }, winter: { blizzard: 3, snow: 4 } },
  },
  {
    id: 'lakes', name: 'Great Lakes', short: 'Lakes', state: 'Illinois · Indiana · Michigan',
    desc: 'Brick towns and lighthouses. Derechos in summer, lake-effect snow in winter.',
    unlockRep: 3500, travelCost: 3800,
    highway: 'I-94',
    route: [[41.88, -87.63], [41.60, -87.34], [41.71, -86.90], [42.12, -86.45], [42.29, -85.59], [42.32, -85.18], [42.25, -84.40], [42.28, -83.74], [42.33, -83.05]],
    hq: 0.05,
    towns: [
      { at: 0.03, name: 'Lakeshore', size: 3 }, { at: 0.12, name: 'Gary Mills', size: 2 }, { at: 0.22, name: 'Michigan City', size: 2 }, { at: 0.34, name: 'Benton Harbor', size: 1 },
      { at: 0.48, name: 'Kalamazoo', size: 2 }, { at: 0.58, name: 'Battle Creek', size: 2 }, { at: 0.72, name: 'Jackson', size: 1 }, { at: 0.83, name: 'Ann Arbor', size: 2 }, { at: 0.97, name: 'Motor City', size: 3 },
    ],
    rivers: [0.07, 0.3, 0.52, 0.78],
    stations: [0.18, 0.62, 0.9],
    biome: 'lakes',
    climate: { spring: { squall: 2, multicell: 2, thunderstorm: 2, fog: 1 }, summer: { squall: 4, thunderstorm: 3, multicell: 2, supercell: 1 }, fall: { squall: 2, fog: 2, snow: 1 }, winter: { snow: 5, blizzard: 3 } },
  },
  {
    id: 'florida', name: 'Florida Peninsula', short: 'Florida', state: 'Florida',
    desc: 'Palms, swamps and the lightning capital of America. Hurricane country.',
    unlockRep: 5000, travelCost: 4800,
    highway: "Florida's Turnpike",
    route: [[25.76, -80.19], [26.12, -80.14], [26.71, -80.05], [27.24, -80.83], [27.80, -81.20], [28.29, -81.41], [28.54, -81.38]],
    hq: 0.05,
    towns: [
      { at: 0.03, name: 'Biscayne', size: 3 }, { at: 0.14, name: 'Lauderdale', size: 2 }, { at: 0.3, name: 'Palm Coast', size: 2 }, { at: 0.5, name: 'Okeechobee', size: 1 },
      { at: 0.66, name: 'Yeehaw Junction', size: 1 }, { at: 0.82, name: 'Kissimmee', size: 2 }, { at: 0.97, name: 'Orange City', size: 3 },
    ],
    rivers: [0.2, 0.4, 0.58, 0.74, 0.9],
    stations: [0.22, 0.6, 0.88],
    biome: 'florida',
    climate: { spring: { thunderstorm: 3, multicell: 2, fog: 2 }, summer: { thunderstorm: 6, multicell: 3, tropical: 2, hurricane: 1 }, fall: { tropical: 2, hurricane: 3, thunderstorm: 3 }, winter: { fog: 3, squall: 2 } },
  },
];
export const REGION = Object.fromEntries(REGIONS.map(r => [r.id, r]));

// Real cities shown on the national radar (labels only).
export const CITIES = [
  ['Seattle', 47.61, -122.33, 1], ['Portland', 45.52, -122.68, 2], ['San Francisco', 37.77, -122.42, 1], ['Los Angeles', 34.05, -118.24, 1],
  ['San Diego', 32.72, -117.16, 2], ['Las Vegas', 36.17, -115.14, 2], ['Phoenix', 33.45, -112.07, 1], ['Salt Lake City', 40.76, -111.89, 2],
  ['Boise', 43.62, -116.2, 3], ['Denver', 39.74, -104.99, 1], ['Albuquerque', 35.08, -106.65, 2], ['El Paso', 31.76, -106.49, 3],
  ['Billings', 45.78, -108.5, 3], ['Bismarck', 46.81, -100.78, 3], ['Rapid City', 44.08, -103.23, 3], ['Omaha', 41.26, -95.93, 2],
  ['Kansas City', 39.1, -94.58, 1], ['Wichita', 37.69, -97.34, 2], ['Oklahoma City', 35.47, -97.52, 1], ['Dallas', 32.78, -96.8, 1],
  ['Houston', 29.76, -95.37, 1], ['San Antonio', 29.42, -98.49, 2], ['Austin', 30.27, -97.74, 3], ['Lubbock', 33.58, -101.85, 3], ['Amarillo', 35.22, -101.83, 3],
  ['Minneapolis', 44.98, -93.27, 1], ['Des Moines', 41.59, -93.62, 3], ['St. Louis', 38.63, -90.2, 2], ['Chicago', 41.88, -87.63, 1],
  ['Detroit', 42.33, -83.05, 2], ['Milwaukee', 43.04, -87.91, 3], ['Indianapolis', 39.77, -86.16, 2], ['Memphis', 35.15, -90.05, 2],
  ['Nashville', 36.16, -86.78, 2], ['New Orleans', 29.95, -90.07, 2], ['Atlanta', 33.75, -84.39, 1], ['Birmingham', 33.52, -86.8, 3],
  ['Jacksonville', 30.33, -81.66, 3], ['Tampa', 27.95, -82.46, 2], ['Orlando', 28.54, -81.38, 3], ['Miami', 25.76, -80.19, 1],
  ['Charlotte', 35.23, -80.84, 2], ['Raleigh', 35.78, -78.64, 3], ['Washington', 38.91, -77.04, 1], ['Philadelphia', 39.95, -75.17, 2],
  ['New York', 40.71, -74.01, 1], ['Boston', 42.36, -71.06, 1], ['Pittsburgh', 40.44, -79.99, 3], ['Cleveland', 41.5, -81.69, 2],
  ['Toronto', 43.65, -79.38, 2], ['Montreal', 45.5, -73.57, 3], ['Winnipeg', 49.9, -97.14, 3], ['Vancouver', 49.28, -123.12, 3],
  ['Monterrey', 25.69, -100.32, 2], ['Chihuahua', 28.63, -106.07, 3], ['Mexico City', 19.43, -99.13, 2],
];
// Country and sea labels for the national radar.
export const MAP_LABELS = [
  ['UNITED STATES', 39.4, -98.6, 0], ['CANADA', 54.5, -104, 0], ['MEXICO', 24.2, -102.6, 0], ['CUBA', 21.9, -79.4, 1], ['THE BAHAMAS', 24.6, -76.6, 2],
  ['Gulf of Mexico', 25.6, -90.4, 1, 'sea'], ['Atlantic Ocean', 32, -69, 1, 'sea'], ['Pacific Ocean', 32, -126, 1, 'sea'],
];

// NWS observation stations for live conditions (ICAO identifiers of major airports).
export const OBS_STATIONS = [
  ['KSEA', 'Seattle'], ['KSFO', 'San Francisco'], ['KLAX', 'Los Angeles'], ['KPHX', 'Phoenix'], ['KDEN', 'Denver'], ['KSLC', 'Salt Lake City'],
  ['KDFW', 'Dallas'], ['KIAH', 'Houston'], ['KOKC', 'Oklahoma City'], ['KICT', 'Wichita'], ['KMCI', 'Kansas City'], ['KMSP', 'Minneapolis'],
  ['KORD', 'Chicago'], ['KDTW', 'Detroit'], ['KATL', 'Atlanta'], ['KMSY', 'New Orleans'], ['KMIA', 'Miami'], ['KMCO', 'Orlando'],
  ['KDCA', 'Washington'], ['KJFK', 'New York'], ['KBOS', 'Boston'], ['KLBB', 'Lubbock'],
];
