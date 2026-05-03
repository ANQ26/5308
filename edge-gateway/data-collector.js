const EventEmitter = require('events');

class DataCollector extends EventEmitter {
  constructor(deviceManager) {
    super();
    this.deviceManager = deviceManager;
    this.sensorData = new Map();
    this.collectionInterval = null;
  }

  startCollection(intervalMs = 5000) {
    this.collectionInterval = setInterval(() => {
      this.collectAllSensorData();
    }, intervalMs);
    console.log(`Data collection started at interval: ${intervalMs}ms`);
  }

  stopCollection() {
    if (this.collectionInterval) {
      clearInterval(this.collectionInterval);
      this.collectionInterval = null;
      console.log('Data collection stopped');
    }
  }

  collectAllSensorData() {
    const sensors = this.deviceManager.getDevicesByType('sensor');
    
    sensors.forEach(sensor => {
      const data = this.generateSensorReading(sensor);
      this.storeSensorData(sensor.id, data);
      this.emit('sensor:data', {
        sensorId: sensor.id,
        sensorType: sensor.sensorType,
        data,
        timestamp: Date.now()
      });
    });

    this.emit('collection:batch', {
      sensors: sensors.length,
      timestamp: Date.now()
    });
  }

  generateSensorReading(sensor) {
    const baseValues = {
      temperature: 22,
      humidity: 50,
      motion: 0,
      light: 500,
      power: 0,
      occupancy: 0
    };

    const baseValue = baseValues[sensor.sensorType] || 0;
    const variance = this.getVarianceForSensorType(sensor.sensorType);
    
    const reading = {
      value: baseValue + (Math.random() * variance * 2 - variance),
      timestamp: Date.now(),
      unit: this.getUnitForSensorType(sensor.sensorType)
    };

    if (sensor.sensorType === 'motion' || sensor.sensorType === 'occupancy') {
      reading.value = Math.random() > 0.7 ? 1 : 0;
    }

    return reading;
  }

  getVarianceForSensorType(sensorType) {
    const variances = {
      temperature: 3,
      humidity: 10,
      light: 200,
      power: 50
    };
    return variances[sensorType] || 5;
  }

  getUnitForSensorType(sensorType) {
    const units = {
      temperature: '°C',
      humidity: '%',
      light: 'lux',
      power: 'W',
      motion: 'boolean',
      occupancy: 'count'
    };
    return units[sensorType] || 'unknown';
  }

  storeSensorData(sensorId, data) {
    if (!this.sensorData.has(sensorId)) {
      this.sensorData.set(sensorId, []);
    }

    const history = this.sensorData.get(sensorId);
    history.push({ ...data, timestamp: Date.now() });

    if (history.length > 100) {
      history.shift();
    }
  }

  getSensorHistory(sensorId, limit = 50) {
    const history = this.sensorData.get(sensorId) || [];
    return history.slice(-limit);
  }

  getLatestSensorReading(sensorId) {
    const history = this.sensorData.get(sensorId);
    if (!history || history.length === 0) return null;
    return history[history.length - 1];
  }

  getRoomTemperature(roomId) {
    const sensors = this.deviceManager.getAllDevices().filter(d => 
      d.type === 'sensor' && 
      d.sensorType === 'temperature' &&
      d.location === roomId
    );

    if (sensors.length === 0) return null;

    const readings = sensors.map(s => this.getLatestSensorReading(s.id));
    const validReadings = readings.filter(r => r !== null);

    if (validReadings.length === 0) return null;

    const avg = validReadings.reduce((sum, r) => sum + r.value, 0) / validReadings.length;
    return {
      average: avg,
      unit: '°C',
      sensors: validReadings.length,
      timestamp: Date.now()
    };
  }

  getRoomOccupancy(roomId) {
    const sensors = this.deviceManager.getAllDevices().filter(d => 
      d.type === 'sensor' && 
      (d.sensorType === 'motion' || d.sensorType === 'occupancy') &&
      d.location === roomId
    );

    for (const sensor of sensors) {
      const reading = this.getLatestSensorReading(sensor.id);
      if (reading && reading.value > 0) {
        return {
          occupied: true,
          confidence: 0.8,
          lastDetected: reading.timestamp
        };
      }
    }

    return {
      occupied: false,
      confidence: 0.6,
      lastDetected: null
    };
  }
}

module.exports = DataCollector;
