const axios = require("axios")
const config = require("../config/apiConfig")

exports.getWeather = async ({ city, lat, lon }) => {
  let finalLat = lat;
  let finalLon = lon;
  let resolvedName = "";

  if (city && (!finalLat || !finalLon)) {
    const geo = await axios.get(
      `${config.geoURL}?name=${encodeURIComponent(city)}`
    );
    if (!geo.data.results || geo.data.results.length === 0) {
      throw new Error("City not found");
    }
    finalLat = geo.data.results[0].latitude;
    finalLon = geo.data.results[0].longitude;
    resolvedName = `${geo.data.results[0].name}, ${geo.data.results[0].country}`;
  }

  if (finalLat === undefined || finalLon === undefined || finalLat === null || finalLon === null || finalLat === "" || finalLon === "") {
    throw new Error("Latitude and longitude or city name is required");
  }

  const weather = await axios.get(
    `${config.weatherURL}?latitude=${finalLat}&longitude=${finalLon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max&timezone=auto`
  );

  return {
    ...weather.data,
    resolvedName: resolvedName || `${parseFloat(finalLat).toFixed(4)}, ${parseFloat(finalLon).toFixed(4)}`
  };
};