const fs = require('fs');
const path = require('path');

// Years: 2021-2033
const years = [2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033];

// Geographies with their region grouping
const regions = {
  "North America": ["U.S.", "Canada"],
  "Europe": ["U.K.", "Germany", "Italy", "France", "Spain", "Russia", "Rest of Europe"],
  "Asia Pacific": ["China", "India", "Japan", "South Korea", "ASEAN", "Australia", "Rest of Asia Pacific"],
  "Latin America": ["Brazil", "Argentina", "Mexico", "Rest of Latin America"],
  "Middle East & Africa": ["GCC", "South Africa", "Rest of Middle East & Africa"]
};

// Segment definitions with market share splits (proportions within each segment type)
// Hierarchical segments: branch nodes are objects, leaf nodes are numbers (market share)
const segmentTypes = {
  "By Offering": {
    "By Inhaler Type": {
      "Metered Dose Inhalers (MDI)": 0.30,
      "Dry Powder Inhalers (DPI)": 0.25,
      "Soft Mist Inhalers (SMI)": 0.15
    },
    "Add On Smart Inhaler Attachments": 0.30
  },
  "By Age Group": {
    "Pediatric Patients (6–17 years)": 0.25,
    "Adults (18–55 years)": 0.50,
    "Geriatric (55+ years)": 0.25
  },
  "By Indication": {
    "Asthma Patients": 0.40,
    "COPD (Chronic Obstructive Pulmonary Disease) Patients": 0.35,
    "Other Respiratory Disorders": {
      "Bronchiectasis": 0.10,
      "Cystic Fibrosis": 0.08,
      "Pulmonary Fibrosis (secondary use)": 0.07
    }
  },
  "By Distribution Channel": {
    "Offline": {
      "Hospital Procurement Channel": 0.25,
      "Specialty Clinics & Respiratory Centers": 0.20,
      "Retail Pharmacy Channel": 0.15,
      "Government Health Programs": 0.10
    },
    "Online": {
      "E-Pharmacy Platforms": 0.18,
      "Company's Own Website": 0.12
    }
  }
};

// Regional base values (USD Million) for 2021 - total market per region
// Global Smart Inhaler market ~$300M in 2021, growing ~12% CAGR
const regionBaseValues = {
  "North America": 120,
  "Europe": 90,
  "Asia Pacific": 50,
  "Latin America": 20,
  "Middle East & Africa": 15
};

// Country share within region (must sum to ~1.0)
const countryShares = {
  "North America": { "U.S.": 0.82, "Canada": 0.18 },
  "Europe": { "U.K.": 0.18, "Germany": 0.22, "Italy": 0.12, "France": 0.16, "Spain": 0.10, "Russia": 0.08, "Rest of Europe": 0.14 },
  "Asia Pacific": { "China": 0.28, "India": 0.12, "Japan": 0.25, "South Korea": 0.12, "ASEAN": 0.10, "Australia": 0.07, "Rest of Asia Pacific": 0.06 },
  "Latin America": { "Brazil": 0.45, "Argentina": 0.15, "Mexico": 0.25, "Rest of Latin America": 0.15 },
  "Middle East & Africa": { "GCC": 0.45, "South Africa": 0.25, "Rest of Middle East & Africa": 0.30 }
};

// Growth rates (CAGR) per region - slightly different for variety
const regionGrowthRates = {
  "North America": 0.115,
  "Europe": 0.108,
  "Asia Pacific": 0.145,
  "Latin America": 0.125,
  "Middle East & Africa": 0.118
};

// Segment-specific growth multipliers (relative to regional base CAGR)
// Only leaf-level segments need multipliers
const segmentGrowthMultipliers = {
  "By Offering": {
    "Metered Dose Inhalers (MDI)": 0.92,
    "Dry Powder Inhalers (DPI)": 1.05,
    "Soft Mist Inhalers (SMI)": 1.15,
    "Add On Smart Inhaler Attachments": 1.25
  },
  "By Age Group": {
    "Pediatric Patients (6–17 years)": 1.12,
    "Adults (18–55 years)": 0.98,
    "Geriatric (55+ years)": 1.08
  },
  "By Indication": {
    "Asthma Patients": 1.05,
    "COPD (Chronic Obstructive Pulmonary Disease) Patients": 0.95,
    "Bronchiectasis": 1.18,
    "Cystic Fibrosis": 1.10,
    "Pulmonary Fibrosis (secondary use)": 1.22
  },
  "By Distribution Channel": {
    "Hospital Procurement Channel": 0.95,
    "Specialty Clinics & Respiratory Centers": 1.05,
    "Retail Pharmacy Channel": 0.90,
    "Government Health Programs": 1.08,
    "E-Pharmacy Platforms": 1.30,
    "Company's Own Website": 1.25
  }
};

// Volume multiplier: units per USD Million (rough: ~500 units per $1M for smart inhalers)
const volumePerMillionUSD = 480;

// Helper: generate hierarchical segment data with aggregated parent nodes
// Branch nodes get year data (sum of children) PLUS their child objects
// This allows selecting "By Inhaler Type" as a segment with aggregated data
function generateHierarchicalSegmentData(segmentTree, segTypeName, baseValue, growthRate, roundFn) {
  const result = {};
  for (const [key, value] of Object.entries(segmentTree)) {
    if (typeof value === 'number') {
      // Leaf node: value is market share proportion
      const segGrowth = growthRate * (segmentGrowthMultipliers[segTypeName][key] || 1.0);
      const segBase = baseValue * value;
      result[key] = generateTimeSeries(segBase, segGrowth, roundFn);
    } else {
      // Branch node: first generate children recursively
      const childData = generateHierarchicalSegmentData(value, segTypeName, baseValue, growthRate, roundFn);

      // Then aggregate children's year data into the branch node
      // The branch node will have year keys (aggregated) AND child object keys
      const aggregated = {};
      for (const year of years) {
        let sum = 0;
        for (const [childKey, childValue] of Object.entries(childData)) {
          if (typeof childValue === 'object' && childValue !== null) {
            // Check if child is a leaf (has year keys directly) or a branch (has nested children)
            if (childValue[year] !== undefined && typeof childValue[year] === 'number') {
              sum += childValue[year];
            }
          }
        }
        aggregated[year] = roundFn(sum);
      }

      // Merge: aggregated year data + child objects
      result[key] = { ...aggregated, ...childData };
    }
  }
  return result;
}

// Helper: build segmentation_analysis structure (hierarchical, for reference)
function buildSegmentStructure(segmentTree) {
  const result = {};
  for (const [key, value] of Object.entries(segmentTree)) {
    if (typeof value === 'number') {
      result[key] = {};
    } else {
      result[key] = buildSegmentStructure(value);
    }
  }
  return result;
}

// Helper: build FLAT segmentation_analysis structure (all leaves at same level)
// This matches the flat data in value.json/volume.json
function buildFlatSegmentStructure(segmentTree) {
  const result = {};
  const extractLeaves = (tree) => {
    for (const [key, value] of Object.entries(tree)) {
      if (typeof value === 'number') {
        result[key] = {};
      } else {
        extractLeaves(value);
      }
    }
  };
  extractLeaves(segmentTree);
  return result;
}

// Seeded pseudo-random for reproducibility
let seed = 42;
function seededRandom() {
  seed = (seed * 16807 + 0) % 2147483647;
  return (seed - 1) / 2147483646;
}

function addNoise(value, noiseLevel = 0.03) {
  return value * (1 + (seededRandom() - 0.5) * 2 * noiseLevel);
}

function roundTo1(val) {
  return Math.round(val * 10) / 10;
}

function roundToInt(val) {
  return Math.round(val);
}

function generateTimeSeries(baseValue, growthRate, roundFn) {
  const series = {};
  for (let i = 0; i < years.length; i++) {
    const year = years[i];
    const rawValue = baseValue * Math.pow(1 + growthRate, i);
    series[year] = roundFn(addNoise(rawValue));
  }
  return series;
}

function generateData(isVolume) {
  const data = {};
  const roundFn = isVolume ? roundToInt : roundTo1;
  const multiplier = isVolume ? volumePerMillionUSD : 1;

  // Generate data for each region and country
  for (const [regionName, countries] of Object.entries(regions)) {
    const regionBase = regionBaseValues[regionName] * multiplier;
    const regionGrowth = regionGrowthRates[regionName];

    // Region-level data (hierarchical segments supported)
    data[regionName] = {};
    for (const [segType, segTree] of Object.entries(segmentTypes)) {
      data[regionName][segType] = generateHierarchicalSegmentData(segTree, segType, regionBase, regionGrowth, roundFn);
    }

    // Add "By Country" for each region
    data[regionName]["By Country"] = {};
    for (const country of countries) {
      const cShare = countryShares[regionName][country];
      const countryGrowthVariation = 1 + (seededRandom() - 0.5) * 0.06;
      const countryBase = regionBase * cShare;
      const countryGrowth = regionGrowth * countryGrowthVariation;
      data[regionName]["By Country"][country] = generateTimeSeries(countryBase, countryGrowth, roundFn);
    }

    // Country-level data
    for (const country of countries) {
      const cShare = countryShares[regionName][country];
      const countryBase = regionBase * cShare;
      const countryGrowthVariation = 1 + (seededRandom() - 0.5) * 0.04;
      const countryGrowth = regionGrowth * countryGrowthVariation;

      data[country] = {};
      for (const [segType, segTree] of Object.entries(segmentTypes)) {
        data[country][segType] = generateHierarchicalSegmentData(segTree, segType, countryBase, countryGrowth, roundFn);
      }
    }
  }

  return data;
}

// Generate both datasets
seed = 42;
const valueData = generateData(false);
seed = 7777;
const volumeData = generateData(true);

// Build segmentation_analysis.json from segment definitions
const segmentationAnalysis = {
  "Global": {}
};
for (const [segType, segTree] of Object.entries(segmentTypes)) {
  segmentationAnalysis["Global"][segType] = buildSegmentStructure(segTree);
}
// Add geography structure
segmentationAnalysis["Global"]["By Region"] = {};
for (const [regionName, countries] of Object.entries(regions)) {
  segmentationAnalysis["Global"]["By Region"][regionName] = {};
  for (const country of countries) {
    segmentationAnalysis["Global"]["By Region"][regionName][country] = {};
  }
}

// Write files
const outDir = path.join(__dirname, 'public', 'data');
fs.writeFileSync(path.join(outDir, 'value.json'), JSON.stringify(valueData, null, 2));
fs.writeFileSync(path.join(outDir, 'volume.json'), JSON.stringify(volumeData, null, 2));
fs.writeFileSync(path.join(outDir, 'segmentation_analysis.json'), JSON.stringify(segmentationAnalysis, null, 2));

console.log('Generated value.json, volume.json, and segmentation_analysis.json successfully');
console.log('Value geographies:', Object.keys(valueData).length);
console.log('Volume geographies:', Object.keys(volumeData).length);
console.log('Segment types:', Object.keys(valueData['North America']));
console.log('Sample - North America, By Offering:', JSON.stringify(valueData['North America']['By Offering'], null, 2));
