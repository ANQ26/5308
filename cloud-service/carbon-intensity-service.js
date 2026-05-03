const axios = require('axios');
const EventEmitter = require('events');

class CarbonIntensityService extends EventEmitter {
  constructor() {
    super();
    this.apiUrl = process.env.CARBON_INTENSITY_API || 'https://api.carbonintensity.org.uk/intensity';
    this.currentIntensity = null;
    this.forecastData = [];
    this.historyData = [];
    this.updateInterval = null;
  }

  async getCurrentIntensity() {
    try {
      const response = await axios.get(`${this.apiUrl}`);
      const data = response.data;
      
      if (data.data && data.data.length > 0) {
        const current = data.data[0];
        this.currentIntensity = {
          value: current.intensity.actual || current.intensity.forecast,
          index: current.intensity.index,
          from: current.from,
          to: current.to,
          timestamp: Date.now()
        };

        this.emit('intensity:updated', this.currentIntensity);
        return this.currentIntensity;
      }
    } catch (error) {
      console.error('Failed to fetch carbon intensity:', error.message);
      return this.getSimulatedIntensity();
    }
  }

  async getForecast(periods = 24) {
    try {
      const response = await axios.get(`${this.apiUrl}/forecast`);
      const data = response.data;
      
      if (data.data) {
        this.forecastData = data.data.slice(0, periods).map(item => ({
          value: item.intensity.forecast,
          index: item.intensity.index,
          from: item.from,
          to: item.to
        }));
        return this.forecastData;
      }
    } catch (error) {
      console.error('Failed to fetch forecast:', error.message);
      return this.getSimulatedForecast(periods);
    }
  }

  async getHistoricalData(from, to) {
    try {
      const response = await axios.get(`${this.apiUrl}/${from}/${to}`);
      const data = response.data;
      
      if (data.data) {
        this.historyData = data.data.map(item => ({
          value: item.intensity.actual,
          index: item.intensity.index,
          from: item.from,
          to: item.to
        }));
        return this.historyData;
      }
    } catch (error) {
      console.error('Failed to fetch historical data:', error.message);
      return this.getSimulatedHistory(from, to);
    }
  }

  getSimulatedIntensity() {
    const hour = new Date().getHours();
    let baseIntensity;

    if (hour >= 7 && hour < 11) {
      baseIntensity = 250 + Math.random() * 100;
    } else if (hour >= 11 && hour < 17) {
      baseIntensity = 300 + Math.random() * 150;
    } else if (hour >= 17 && hour < 22) {
      baseIntensity = 350 + Math.random() * 100;
    } else {
      baseIntensity = 150 + Math.random() * 80;
    }

    const intensity = Math.round(baseIntensity);
    let index;
    if (intensity < 200) index = 'very low';
    else if (intensity < 300) index = 'low';
    else if (intensity < 400) index = 'moderate';
    else if (intensity < 500) index = 'high';
    else index = 'very high';

    this.currentIntensity = {
      value: intensity,
      index,
      timestamp: Date.now()
    };

    return this.currentIntensity;
  }

  getSimulatedForecast(periods = 24) {
    const forecast = [];
    const now = new Date();

    for (let i = 0; i < periods; i++) {
      const forecastTime = new Date(now.getTime() + i * 30 * 60 * 1000);
      const hour = forecastTime.getHours();
      
      let intensity;
      if (hour >= 7 && hour < 11) {
        intensity = 250 + Math.random() * 100;
      } else if (hour >= 11 && hour < 17) {
        intensity = 300 + Math.random() * 150;
      } else if (hour >= 17 && hour < 22) {
        intensity = 350 + Math.random() * 100;
      } else {
        intensity = 150 + Math.random() * 80;
      }

      let index;
      if (intensity < 200) index = 'very low';
      else if (intensity < 300) index = 'low';
      else if (intensity < 400) index = 'moderate';
      else if (intensity < 500) index = 'high';
      else index = 'very high';

      forecast.push({
        value: Math.round(intensity),
        index,
        from: forecastTime.toISOString(),
        to: new Date(forecastTime.getTime() + 30 * 60 * 1000).toISOString()
      });
    }

    this.forecastData = forecast;
    return forecast;
  }

  getSimulatedHistory(from, to) {
    const history = [];
    const startTime = new Date(from);
    const endTime = new Date(to);

    let current = new Date(startTime);
    while (current < endTime) {
      const hour = current.getHours();
      
      let intensity;
      if (hour >= 7 && hour < 11) {
        intensity = 250 + Math.random() * 100;
      } else if (hour >= 11 && hour < 17) {
        intensity = 300 + Math.random() * 150;
      } else if (hour >= 17 && hour < 22) {
        intensity = 350 + Math.random() * 100;
      } else {
        intensity = 150 + Math.random() * 80;
      }

      let index;
      if (intensity < 200) index = 'very low';
      else if (intensity < 300) index = 'low';
      else if (intensity < 400) index = 'moderate';
      else if (intensity < 500) index = 'high';
      else index = 'very high';

      history.push({
        value: Math.round(intensity),
        index,
        from: current.toISOString(),
        to: new Date(current.getTime() + 30 * 60 * 1000).toISOString()
      });

      current = new Date(current.getTime() + 30 * 60 * 1000);
    }

    this.historyData = history;
    return history;
  }

  getLowCarbonWindow(durationMinutes = 60) {
    if (this.forecastData.length === 0) return null;

    let bestWindow = null;
    let minAverage = Infinity;

    const windowsNeeded = Math.ceil(durationMinutes / 30);

    for (let i = 0; i <= this.forecastData.length - windowsNeeded; i++) {
      const window = this.forecastData.slice(i, i + windowsNeeded);
      const average = window.reduce((sum, item) => sum + item.value, 0) / window.length;

      if (average < minAverage) {
        minAverage = average;
        bestWindow = {
          from: window[0].from,
          to: window[window.length - 1].to,
          averageIntensity: average,
          items: window
        };
      }
    }

    return bestWindow;
  }

  getIntensityLevel(value) {
    if (value < 200) return 'very_low';
    if (value < 300) return 'low';
    if (value < 400) return 'moderate';
    if (value < 500) return 'high';
    return 'very_high';
  }

  getCarbonSavings(energyKwh, fromIntensity, toIntensity) {
    const fromCarbon = energyKwh * (fromIntensity / 1000);
    const toCarbon = energyKwh * (toIntensity / 1000);
    const savings = fromCarbon - toCarbon;

    return {
      originalCarbon: fromCarbon,
      optimizedCarbon: toCarbon,
      savingsKg: savings,
      savingsPercentage: (savings / fromCarbon) * 100
    };
  }

  startMonitoring(intervalMs = 300000) {
    this.getCurrentIntensity();
    this.getForecast(48);

    this.updateInterval = setInterval(async () => {
      await this.getCurrentIntensity();
      await this.getForecast(48);
    }, intervalMs);

    console.log(`Carbon intensity monitoring started (interval: ${intervalMs}ms)`);
  }

  stopMonitoring() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
      console.log('Carbon intensity monitoring stopped');
    }
  }
}

module.exports = CarbonIntensityService;
