'use strict';

// Energy and environmental impact calculations.
// Sources:
//   IEA (2024) "Electricity 2024: Analysis and Forecast to 2026"
//   Goldman Sachs Research (2024) "AI is set to drive 160% increase in data center power demand"
//   Patterson et al. (2021) "Carbon and the Cloud: Large Language Model Training and Inference"
//
// Mid-range estimate: 0.003 kWh per 1000 tokens
// Assumes NVIDIA H100-class GPU, shared inference cluster, ~30% utilization
// Range in literature: 0.001–0.010 kWh per 1000 tokens

const ENERGY_PER_1000_TOKENS_KWH = 0.003;

// IEA 2023 global average grid carbon intensity
const CO2_PER_KWH_KG = 0.23;

function calcEnergy(totalTokens) {
  return (totalTokens / 1000) * ENERGY_PER_1000_TOKENS_KWH;
}

function calcCO2(energyKwh) {
  return energyKwh * CO2_PER_KWH_KG;
}

function compensationSuggestions(energyKwh, co2Kg) {
  return {
    acOffMinutes: Math.round((energyKwh / 1.5) * 60 * 10) / 10,
    treesToPlant: Math.round((co2Kg / 0.06) * 100) / 100,
    ledHoursOff:  Math.round((energyKwh / 0.01) * 10) / 10,
    carKmAvoided: Math.round((co2Kg / 0.12) * 10) / 10,
  };
}

function formatEnergy(kwh) {
  if (kwh < 0.001) return `${(kwh * 1000000).toFixed(2)} µWh`;
  if (kwh < 1)     return `${(kwh * 1000).toFixed(3)} Wh`;
  return `${kwh.toFixed(4)} kWh`;
}

function formatCO2(kg) {
  if (kg < 0.001) return `${(kg * 1000000).toFixed(2)} µg`;
  if (kg < 1)     return `${(kg * 1000).toFixed(3)} g`;
  return `${kg.toFixed(4)} kg`;
}

function formatTokens(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000)    return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

if (typeof module !== 'undefined') {
  module.exports = {
    calcEnergy, calcCO2, compensationSuggestions,
    formatEnergy, formatCO2, formatTokens,
    ENERGY_PER_1000_TOKENS_KWH, CO2_PER_KWH_KG,
  };
}
