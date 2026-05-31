// State Management Variables
let activeUnit = localStorage.getItem('weatherUnit') || 'C';
let favorites = JSON.parse(localStorage.getItem('favCities')) || [];
let currentWeatherData = null;
let activeForecastTab = 'hourly';
let activeChartMetric = 'temp';
let chartInstance = null;
let selectedCoordinates = null; // Stores {lat, lon, name} when selected from autocomplete

const input = document.getElementById("cityInput");
const suggestions = document.getElementById("suggestions");
const welcomePlaceholder = document.getElementById("welcomePlaceholder");
const dashboardResults = document.getElementById("dashboardResults");
const loadingOverlay = document.getElementById("loadingOverlay");

// Initialize application on load
window.onload = () => {
  setupUnitUI();
  renderFavoritesList();
  
  // Enter key press triggers search
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      searchWeather();
    }
  });

  // Autocomplete Listener
  input.addEventListener("input", debounce(handleAutocomplete, 300));

  // Close autocomplete suggestions when clicking outside
  document.addEventListener("click", (e) => {
    if (e.target !== input && e.target !== suggestions) {
      suggestions.style.display = "none";
    }
  });
};

// Debounce helper function to reduce API geocoding hits
function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// 1. UNIT SELECTION SETUP & HANDLERS
function setupUnitUI() {
  document.getElementById('unitC').classList.toggle('active', activeUnit === 'C');
  document.getElementById('unitF').classList.toggle('active', activeUnit === 'F');
}

function changeUnit(unit) {
  if (activeUnit === unit) return;
  activeUnit = unit;
  localStorage.setItem('weatherUnit', activeUnit);
  setupUnitUI();
  if (currentWeatherData) {
    renderWeatherData();
  }
}

// Helper: Convert C to F
function convertTemp(cVal) {
  if (cVal === undefined || cVal === null) return "--";
  if (activeUnit === 'F') {
    return Math.round((cVal * 9) / 5 + 32);
  }
  return Math.round(cVal);
}

// Helper: Convert km/h to mph
function convertWindSpeed(kmhVal) {
  if (activeUnit === 'F') {
    return Math.round(kmhVal * 0.621371) + " mph";
  }
  return Math.round(kmhVal) + " km/h";
}

// 2. WMO WEATHER INTERPRETATION MAPPING
function getWMOInterpretation(code, isDay) {
  const isDayVal = isDay === undefined ? 1 : isDay;
  const mappings = {
    0: { desc: "Clear sky", icon: isDayVal ? "fa-sun text-warning" : "fa-moon text-primary", class: "weather-sunny" },
    1: { desc: "Mainly clear", icon: isDayVal ? "fa-cloud-sun text-warning" : "fa-cloud-moon text-primary", class: "weather-cloudy" },
    2: { desc: "Partly cloudy", icon: isDayVal ? "fa-cloud-sun text-warning" : "fa-cloud-moon text-primary", class: "weather-cloudy" },
    3: { desc: "Overcast", icon: "fa-cloud text-secondary", class: "weather-cloudy" },
    45: { desc: "Foggy", icon: "fa-smog text-muted", class: "weather-cloudy" },
    48: { desc: "Depositing rime fog", icon: "fa-smog text-muted", class: "weather-cloudy" },
    51: { desc: "Light drizzle", icon: "fa-cloud-rain text-info", class: "weather-rainy" },
    53: { desc: "Moderate drizzle", icon: "fa-cloud-rain text-info", class: "weather-rainy" },
    55: { desc: "Dense drizzle", icon: "fa-cloud-rain text-info", class: "weather-rainy" },
    56: { desc: "Light freezing drizzle", icon: "fa-snowflake text-info", class: "weather-snowy" },
    57: { desc: "Dense freezing drizzle", icon: "fa-snowflake text-info", class: "weather-snowy" },
    61: { desc: "Slight rain", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    63: { desc: "Moderate rain", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    65: { desc: "Heavy rain", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    66: { desc: "Light freezing rain", icon: "fa-cloud-showers-water text-info", class: "weather-rainy" },
    67: { desc: "Heavy freezing rain", icon: "fa-cloud-showers-water text-info", class: "weather-rainy" },
    71: { desc: "Slight snow", icon: "fa-snowflake text-white", class: "weather-snowy" },
    73: { desc: "Moderate snow", icon: "fa-snowflake text-white", class: "weather-snowy" },
    75: { desc: "Heavy snow", icon: "fa-snowflake text-white", class: "weather-snowy" },
    77: { desc: "Snow grains", icon: "fa-snowflake text-white", class: "weather-snowy" },
    80: { desc: "Slight rain showers", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    81: { desc: "Moderate rain showers", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    82: { desc: "Violent rain showers", icon: "fa-cloud-showers-heavy text-info", class: "weather-rainy" },
    85: { desc: "Slight snow showers", icon: "fa-snowflake text-white", class: "weather-snowy" },
    86: { desc: "Heavy snow showers", icon: "fa-snowflake text-white", class: "weather-snowy" },
    95: { desc: "Thunderstorm", icon: "fa-cloud-bolt text-warning", class: "weather-thunder" },
    96: { desc: "Thunderstorm with slight hail", icon: "fa-cloud-bolt text-warning", class: "weather-thunder" },
    99: { desc: "Thunderstorm with heavy hail", icon: "fa-cloud-bolt text-warning", class: "weather-thunder" }
  };
  return mappings[code] || { desc: "Unknown", icon: "fa-question text-secondary", class: "weather-cloudy" };
}

// 3. AUTOCOMPLETE SUGGESTIONS HANDLER
async function handleAutocomplete() {
  const val = input.value.trim();
  if (val.length < 2) {
    suggestions.innerHTML = "";
    suggestions.style.display = "none";
    return;
  }

  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(val)}`);
    const data = await res.json();
    suggestions.innerHTML = "";

    if (data.results && data.results.length > 0) {
      data.results.slice(0, 5).forEach(city => {
        const div = document.createElement("div");
        div.classList.add("suggestion");
        
        // Structure name: City, Region (if exists), Country
        const locationStr = `${city.name}${city.admin1 ? ', ' + city.admin1 : ''}, ${city.country}`;
        div.innerHTML = `<i class="fa-solid fa-location-dot"></i><span>${locationStr}</span>`;
        
        div.onclick = () => {
          input.value = `${city.name}, ${city.country}`;
          selectedCoordinates = {
            lat: city.latitude,
            lon: city.longitude,
            name: `${city.name}, ${city.country}`
          };
          suggestions.innerHTML = "";
          suggestions.style.display = "none";
          searchWeather(); // Instantly trigger search on click
        };
        suggestions.appendChild(div);
      });
      suggestions.style.display = "block";
    } else {
      suggestions.style.display = "none";
    }
  } catch (error) {
    console.error("Autocomplete fetching error:", error);
  }
}

// 4. GEOLOCATION SEARCH API
function geolocateUser() {
  if (!navigator.geolocation) {
    alert("Geolocation is not supported by your browser");
    return;
  }

  showLoader(true);
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const lat = position.coords.latitude;
      const lon = position.coords.longitude;
      selectedCoordinates = {
        lat: lat,
        lon: lon,
        name: null // Will be resolved into coordinate numbers on the backend
      };
      input.value = ""; // Clear input to show gps search is in progress
      fetchWeatherAPI(null, lat, lon);
    },
    (error) => {
      showLoader(false);
      let errMsg = "Unable to retrieve your location";
      if (error.code === error.PERMISSION_DENIED) errMsg = "Location access denied. Please enable location permissions.";
      alert(errMsg);
    },
    { enableHighAccuracy: true, timeout: 5000 }
  );
}

// 5. CORE WEATHER SEARCH FUNCTION
async function searchWeather() {
  const city = input.value.trim();
  suggestions.style.display = "none";

  if (!city && !selectedCoordinates) {
    alert("Please enter a city name or select a location");
    return;
  }

  showLoader(true);

  // If there are coordinates cached and matching the input name, use coordinates directly for accurate location
  if (selectedCoordinates && selectedCoordinates.name === city) {
    fetchWeatherAPI(null, selectedCoordinates.lat, selectedCoordinates.lon);
  } else {
    // Standard city name string fallback
    selectedCoordinates = null; // Reset coordinates
    fetchWeatherAPI(city);
  }
}

// API Fetch Helper
async function fetchWeatherAPI(city = null, lat = null, lon = null) {
  try {
    let queryParams = "";
    if (lat !== null && lon !== null) {
      queryParams = `lat=${lat}&lon=${lon}`;
    } else if (city) {
      queryParams = `city=${encodeURIComponent(city)}`;
    }

    const res = await fetch(`/api/weather?${queryParams}`);
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || "Failed to fetch weather data");
    }

    currentWeatherData = await res.json();
    showLoader(false);
    
    // Toggle dashboard views
    welcomePlaceholder.style.display = "none";
    dashboardResults.style.display = "flex";
    
    renderWeatherData();
  } catch (error) {
    showLoader(false);
    alert(error.message);
    console.error("Fetch weather error:", error);
  }
}

// Loading state controller
function showLoader(show) {
  if (show) {
    loadingOverlay.classList.add("active");
  } else {
    loadingOverlay.classList.remove("active");
  }
}

// 6. RENDER WEATHER DATA VISUALLY
function renderWeatherData() {
  if (!currentWeatherData) return;

  const data = currentWeatherData;
  const current = data.current;
  const daily = data.daily;
  const hourly = data.hourly;
  const resolvedName = data.resolvedName;

  // Set WMO mapping
  const weatherMap = getWMOInterpretation(current.weather_code, current.is_day);

  // 6a. Dynamic background classes on body
  document.body.className = document.body.className.includes('light') ? 'light' : ''; // keep light mode
  document.body.classList.add(weatherMap.class);
  if (current.is_day === 0 && weatherMap.class === "weather-sunny") {
    // If night and sunny, change theme to clear night
    document.body.classList.remove("weather-sunny");
    document.body.classList.add("weather-night");
  }

  // 6b. Primary Card details
  document.getElementById("currentCity").innerText = resolvedName;
  document.getElementById("currentWeatherIcon").className = `fa-solid ${weatherMap.icon} weather-icon`;
  document.getElementById("currentTemperature").innerText = `${convertTemp(current.temperature_2m)}°${activeUnit}`;
  document.getElementById("currentWeatherDesc").innerText = weatherMap.desc;
  
  const highTemp = convertTemp(daily.temperature_2m_max[0]);
  const lowTemp = convertTemp(daily.temperature_2m_min[0]);
  document.getElementById("currentHighLow").innerHTML = `H: ${highTemp}°${activeUnit} &nbsp;•&nbsp; L: ${lowTemp}°${activeUnit}`;

  // Formatted date string
  const dateOptions = { weekday: 'long', month: 'short', day: 'numeric' };
  const localDate = new Date();
  document.getElementById("currentDate").innerText = localDate.toLocaleDateString('en-US', dateOptions);

  // 6c. Favorite Toggle Styling
  updateStarIcon(resolvedName);

  // 6d. Detailed Metrics Grid
  document.getElementById("feelsLikeVal").innerText = `${convertTemp(current.apparent_temperature)}°${activeUnit}`;
  document.getElementById("humidityVal").innerText = `${Math.round(current.relative_humidity_2m)}%`;
  
  // UV Index processing
  const maxUV = Math.round(daily.uv_index_max[0]);
  let uvLabel = "Low";
  if (maxUV >= 3 && maxUV <= 5) uvLabel = "Mod";
  else if (maxUV >= 6 && maxUV <= 7) uvLabel = "High";
  else if (maxUV >= 8 && maxUV <= 10) uvLabel = "Very High";
  else if (maxUV >= 11) uvLabel = "Extreme";
  document.getElementById("uvVal").innerText = `${maxUV} (${uvLabel})`;

  // Wind metrics with direction arrow
  const windSpd = convertWindSpeed(current.wind_speed_10m);
  const windDir = current.wind_direction_10m;
  document.getElementById("windVal").innerHTML = `${windSpd} <i class="fa-solid fa-arrow-up-long" style="transform: rotate(${windDir}deg); font-size: 0.85rem; margin-left: 2px;" title="Wind direction: ${windDir}°"></i>`;

  // Precipitation Probability (hourly current or daily probability)
  const currentHour = localDate.getHours();
  const rainChance = hourly.precipitation_probability[currentHour] || 0;
  document.getElementById("rainVal").innerText = `${rainChance}%`;

  document.getElementById("pressureVal").innerText = `${Math.round(current.surface_pressure)} hPa`;

  // Sunrise/Sunset formatting
  const sunriseTime = new Date(daily.sunrise[0]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const sunsetTime = new Date(daily.sunset[0]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  document.getElementById("sunriseVal").innerText = sunriseTime;
  document.getElementById("sunsetVal").innerText = sunsetTime;

  // 6e. Render Tabs forecasts
  renderForecastTabs();

  // 6f. Load interactive chart
  renderAnalyticsChart();

  // 6g. Insights generator
  generateSmartInsights(current, daily, hourly, rainChance);
}

// 7. RENDER TABS FOR FORECAST (Hourly vs Daily)
function renderForecastTabs() {
  const containerHourly = document.getElementById("hourlyForecastContainer");
  const containerDaily = document.getElementById("dailyForecastContainer");
  
  if (activeForecastTab === 'hourly') {
    containerHourly.style.display = "flex";
    containerDaily.style.display = "none";
    renderHourlyForecast();
  } else {
    containerHourly.style.display = "none";
    containerDaily.style.display = "grid";
    renderDailyForecast();
  }
}

function switchForecastTab(tab) {
  if (activeForecastTab === tab) return;
  activeForecastTab = tab;
  document.getElementById('btnHourly').classList.toggle('active', tab === 'hourly');
  document.getElementById('btnDaily').classList.toggle('active', tab === 'daily');
  renderForecastTabs();
}

// Hourly Cards Rendering (24-Hour Slider)
function renderHourlyForecast() {
  const container = document.getElementById("hourlyForecastContainer");
  container.innerHTML = "";
  
  const hourly = currentWeatherData.hourly;
  const currentHour = new Date().getHours();
  
  // Show 24 hours of data starting from current hour
  for (let i = currentHour; i < currentHour + 24; i++) {
    const dataIndex = i % 24; // Ensure index maps to 24-hr array indices
    let hourLabel = i;
    let meridian = "AM";
    if (i >= 24) hourLabel = i - 24;
    
    if (hourLabel === 0) {
      hourLabel = 12;
      meridian = "AM";
    } else if (hourLabel === 12) {
      meridian = "PM";
    } else if (hourLabel > 12) {
      hourLabel = hourLabel - 12;
      meridian = "PM";
    }

    const temp = convertTemp(hourly.temperature_2m[dataIndex]);
    const rainProb = hourly.precipitation_probability[dataIndex] || 0;
    
    // Check day/night for hourly icon mapping (assume day is 6 to 18)
    const isDay = dataIndex >= 6 && dataIndex <= 18 ? 1 : 0;
    const weatherMap = getWMOInterpretation(hourly.weather_code[dataIndex], isDay);

    const card = document.createElement("div");
    card.classList.add("hourly-card");
    if (dataIndex === currentHour) {
      card.style.borderColor = "var(--accent)";
      card.style.background = "var(--accent-glow)";
    }
    
    card.innerHTML = `
      <span class="hourly-time">${hourLabel} ${meridian}</span>
      <i class="fa-solid ${weatherMap.icon} hourly-icon" title="${weatherMap.desc}"></i>
      <span class="hourly-temp">${temp}°</span>
      <span class="hourly-rain"><i class="fa-solid fa-droplet fs-7"></i>${rainProb}%</span>
    `;
    container.appendChild(card);
  }
}

// Daily Grid Outlook Rendering (7-Day Outlook)
function renderDailyForecast() {
  const container = document.getElementById("dailyForecastContainer");
  container.innerHTML = "";
  
  const daily = currentWeatherData.daily;
  
  for (let i = 0; i < 7; i++) {
    const date = new Date(daily.time[i]);
    const dayLabel = i === 0 ? "Today" : date.toLocaleDateString('en-US', { weekday: 'short' });
    const dateLabel = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    
    const tempMax = convertTemp(daily.temperature_2m_max[i]);
    const tempMin = convertTemp(daily.temperature_2m_min[i]);
    
    const weatherMap = getWMOInterpretation(daily.weather_code[i], 1); // assume day for daily icon
    const rainProb = daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : (daily.precipitation_sum[i] > 0 ? 80 : 10);

    const card = document.createElement("div");
    card.classList.add("daily-card");
    
    card.innerHTML = `
      <span class="daily-day">${dayLabel}</span>
      <span class="daily-date">${dateLabel}</span>
      <i class="fa-solid ${weatherMap.icon} daily-icon" title="${weatherMap.desc}"></i>
      <div class="daily-temps">
        <span class="daily-temp-max">${tempMax}°</span>
        <span class="daily-temp-min">${tempMin}°</span>
      </div>
      <span class="daily-rain"><i class="fa-solid fa-droplet fs-7"></i>${rainProb}%</span>
    `;
    container.appendChild(card);
  }
}

// 8. RICH ANALYTICS CHARTS (Chart.js implementation)
function renderAnalyticsChart() {
  const ctx = document.getElementById("chart").getContext("2d");
  if (chartInstance) {
    chartInstance.destroy();
  }

  const hourly = currentWeatherData.hourly;
  const currentHour = new Date().getHours();
  
  // Labels for the next 24 hours
  const labels = [];
  const chartData = [];
  
  let labelText = "Temperature";
  let color = "#38bdf8"; // blue
  let fillGradientStart = "rgba(56, 189, 248, 0.35)";
  let fillGradientEnd = "rgba(56, 189, 248, 0.0)";
  let yUnit = `°${activeUnit}`;

  for (let i = currentHour; i < currentHour + 24; i++) {
    const dataIndex = i % 24;
    let hr = i >= 24 ? i - 24 : i;
    labels.push(`${hr}:00`);

    if (activeChartMetric === 'temp') {
      chartData.push(convertTemp(hourly.temperature_2m[dataIndex]));
    } else if (activeChartMetric === 'rain') {
      chartData.push(hourly.precipitation_probability[dataIndex] || 0);
    } else if (activeChartMetric === 'wind') {
      // Wind speed conversion
      const speed = hourly.wind_speed_10m[dataIndex];
      chartData.push(activeUnit === 'F' ? Math.round(speed * 0.621371) : Math.round(speed));
    }
  }

  if (activeChartMetric === 'rain') {
    labelText = "Rain Probability";
    color = "#3b82f6"; // solid royal blue
    fillGradientStart = "rgba(59, 130, 246, 0.35)";
    fillGradientEnd = "rgba(59, 130, 246, 0.0)";
    yUnit = "%";
  } else if (activeChartMetric === 'wind') {
    labelText = "Wind Speed";
    color = "#14b8a6"; // teal
    fillGradientStart = "rgba(20, 184, 166, 0.35)";
    fillGradientEnd = "rgba(20, 184, 166, 0.0)";
    yUnit = activeUnit === 'F' ? " mph" : " km/h";
  }

  // Create elegant gradient under curves
  const gradient = ctx.createLinearGradient(0, 0, 0, 250);
  gradient.addColorStop(0, fillGradientStart);
  gradient.addColorStop(1, fillGradientEnd);

  // Chart configuration
  const config = {
    type: "line",
    data: {
      labels: labels,
      datasets: [{
        label: labelText,
        data: chartData,
        borderColor: color,
        borderWidth: 3,
        backgroundColor: gradient,
        fill: true,
        tension: 0.4,
        pointBackgroundColor: color,
        pointHoverRadius: 7,
        pointRadius: 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.85)',
          titleFont: { family: 'Outfit', size: 13 },
          bodyFont: { family: 'Inter', size: 12 },
          callbacks: {
            label: function(context) {
              return ` ${context.dataset.label}: ${context.raw}${yUnit}`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: 'rgba(255, 255, 255, 0.5)',
            font: { family: 'Inter', size: 10 }
          }
        },
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: {
            color: 'rgba(255, 255, 255, 0.5)',
            font: { family: 'Inter', size: 10 },
            callback: function(value) { return value + yUnit; }
          }
        }
      }
    }
  };

  // Adjust ticks for Light theme colors
  if (document.body.classList.contains('light')) {
    config.options.scales.x.ticks.color = '#475569';
    config.options.scales.y.ticks.color = '#475569';
    config.options.scales.y.grid.color = 'rgba(0, 0, 0, 0.05)';
  }

  chartInstance = new Chart(ctx, config);
}

function switchChartMetric(metric) {
  if (activeChartMetric === metric) return;
  activeChartMetric = metric;
  
  document.getElementById('chartBtnTemp').classList.toggle('active', metric === 'temp');
  document.getElementById('chartBtnRain').classList.toggle('active', metric === 'rain');
  document.getElementById('chartBtnWind').classList.toggle('active', metric === 'wind');
  
  if (currentWeatherData) {
    renderAnalyticsChart();
  }
}

// 9. SMART AI RECOMMENDATIONS / INSIGHTS
function generateSmartInsights(current, daily, hourly, currentRainProb) {
  const insights = [];
  
  // 9a. Temperature insights
  const tempC = current.temperature_2m;
  if (tempC < 5) {
    insights.push({ icon: "fa-snowflake text-info", text: "Freezing temperatures! Wear heavy layers, gloves, and a beanie." });
  } else if (tempC >= 5 && tempC < 15) {
    insights.push({ icon: "fa-shirt text-primary", text: "Chilly weather. A warm jacket or thermal sweater is recommended." });
  } else if (tempC >= 15 && tempC < 25) {
    insights.push({ icon: "fa-shirt text-success", text: "Mild and comfortable temperatures. Perfect for standard light apparel." });
  } else {
    insights.push({ icon: "fa-sun text-warning", text: "Warm conditions! Dress in light breathable fabrics and stay hydrated." });
  }

  // 9b. Rain insights
  if (currentRainProb > 50) {
    insights.push({ icon: "fa-umbrella text-danger", text: "High probability of rain now. Carry an umbrella or waterproof raincoat." });
  } else if (daily.precipitation_sum[0] > 2) {
    insights.push({ icon: "fa-cloud-rain text-primary", text: "Rain sum looks noticeable today. Plan indoor workouts or commute alternatives." });
  } else {
    insights.push({ icon: "fa-person-running text-success", text: "Clear of heavy downpours. Excellent conditions for jogging and cycling!" });
  }

  // 9c. UV Index insights
  const uvMax = daily.uv_index_max[0];
  if (uvMax >= 6) {
    insights.push({ icon: "fa-hat-cowboy text-warning", text: "High UV index exposure today. Wear SPF sunscreen, shades, and sun hats." });
  }

  // 9d. Wind insights
  if (current.wind_speed_10m > 25) {
    insights.push({ icon: "fa-wind text-warning", text: "Breezy conditions today. Hold onto unsecured hats and check lightweight outer items." });
  }

  // Render on UI
  const list = document.getElementById("insightsList");
  list.innerHTML = insights.map(item => `
    <li><i class="fa-solid ${item.icon}"></i> ${item.text}</li>
  `).join("");
}

// 10. LOCAL FAVORITE LOCATIONS MANAGER
function renderFavoritesList() {
  const listContainer = document.getElementById("favoritesList");
  if (favorites.length === 0) {
    listContainer.innerHTML = "";
    listContainer.style.display = "none";
    return;
  }

  listContainer.innerHTML = "";
  favorites.forEach(fav => {
    const badge = document.createElement("div");
    badge.classList.add("favorite-badge");
    
    // Clicking badge searches for location immediately
    badge.innerHTML = `
      <span onclick="searchFavorite('${fav.name}', ${fav.lat}, ${fav.lon})"><i class="fa-solid fa-star text-warning"></i> ${fav.name}</span>
      <span class="remove-fav" onclick="removeFavorite('${fav.name}', event)"><i class="fa-solid fa-xmark"></i></span>
    `;
    listContainer.appendChild(badge);
  });
  listContainer.style.display = "flex";
}

function searchFavorite(name, lat, lon) {
  showLoader(true);
  selectedCoordinates = { lat, lon, name };
  input.value = name;
  fetchWeatherAPI(null, lat, lon);
}

function toggleFavorite() {
  if (!currentWeatherData) return;
  const name = currentWeatherData.resolvedName;
  const lat = currentWeatherData.latitude;
  const lon = currentWeatherData.longitude;

  const index = favorites.findIndex(fav => fav.name === name);
  if (index === -1) {
    // Add to favorites list
    favorites.push({ name, lat, lon });
    alert(`${name} added to your favorites list!`);
  } else {
    // Remove from favorites list
    favorites.splice(index, 1);
    alert(`${name} removed from your favorites list.`);
  }

  localStorage.setItem('favCities', JSON.stringify(favorites));
  renderFavoritesList();
  updateStarIcon(name);
}

function removeFavorite(name, event) {
  event.stopPropagation(); // Prevent launching query when deleting
  favorites = favorites.filter(fav => fav.name !== name);
  localStorage.setItem('favCities', JSON.stringify(favorites));
  renderFavoritesList();
  if (currentWeatherData && currentWeatherData.resolvedName === name) {
    updateStarIcon(name);
  }
}

function updateStarIcon(name) {
  const isFav = favorites.some(fav => fav.name === name);
  const btn = document.getElementById("favoriteToggle");
  if (btn) {
    if (isFav) {
      btn.className = "fav-toggle-btn active";
      btn.innerHTML = `<i class="fa-solid fa-star"></i>`;
    } else {
      btn.className = "fav-toggle-btn";
      btn.innerHTML = `<i class="fa-regular fa-star"></i>`;
    }
  }
}

// 11. DARK/LIGHT THEME SWITCHER
function toggleMode() {
  document.body.classList.toggle("light");
  const isLight = document.body.classList.contains("light");
  
  // Save preference
  localStorage.setItem('themeMode', isLight ? 'light' : 'dark');
  
  // Update icon styling
  const icon = document.getElementById("themeIcon");
  if (isLight) {
    icon.className = "fa-solid fa-sun text-warning";
  } else {
    icon.className = "fa-solid fa-moon text-white";
  }

  // Redraw chart to update tick colors
  if (currentWeatherData) {
    renderAnalyticsChart();
  }
}

// Auto load saved theme on load
(function loadSavedTheme() {
  const savedTheme = localStorage.getItem('themeMode');
  if (savedTheme === 'light') {
    document.body.classList.add("light");
    const icon = document.getElementById("themeIcon");
    if (icon) icon.className = "fa-solid fa-sun text-warning";
  }
})();