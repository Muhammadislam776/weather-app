const weatherService = require("../services/weatherService")

exports.getWeather = async (req, res) => {
  try {
    const { city, lat, lon } = req.query;
    const data = await weatherService.getWeather({ city, lat, lon });
    res.json(data);
  } catch (error) {
    console.error("Error in getWeather:", error.message);
    res.status(500).json({
      error: error.message || "Weather data not found"
    });
  }
};