const EventEmitter = require('events');

class BaseSensor extends EventEmitter {
  constructor(sensorInfo) {
    super();
    this.id = sensorInfo.id;
    this.name = sensorInfo.name;
    this.type = sensorInfo.type;
    this.sensorType = sensorInfo.sensorType;
    this.location = sensorInfo.location;
    this.unit = sensorInfo.unit;
    this.interval = sensorInfo.interval || 5000;
    this.enabled = sensorInfo.enabled !== false;
    
    this.currentValue = sensorInfo.initialValue || 0;
    this.minValue = sensorInfo.minValue || 0;
    this.maxValue = sensorInfo.maxValue || 100;
    this.variance = sensorInfo.variance || 5;
    
    this.lastUpdate = Date.now();
    this.readingInterval = null;
    this.readingHistory = [];
  }

  start() {
    if (!this.enabled) return;
    
    this.readingInterval = setInterval(() => {
      this.takeReading();
    }, this.interval);
    
    console.log(`Sensor ${this.name} started with interval ${this.interval}ms`);
    return this;
  }

  stop() {
    if (this.readingInterval) {
      clearInterval(this.readingInterval);
      this.readingInterval = null;
      console.log(`Sensor ${this.name} stopped`);
    }
    return this;
  }

  takeReading() {
    this.currentValue = this.generateReading();
    this.lastUpdate = Date.now();
    
    this.readingHistory.push({
      value: this.currentValue,
      timestamp: this.lastUpdate
    });

    if (this.readingHistory.length > 100) {
      this.readingHistory.shift();
    }

    this.emit('reading', {
      id: this.id,
      name: this.name,
      sensorType: this.sensorType,
      location: this.location,
      value: this.currentValue,
      unit: this.unit,
      timestamp: this.lastUpdate
    });

    return this.currentValue;
  }

  generateReading() {
    const change = (Math.random() * this.variance * 2) - this.variance;
    let newValue = this.currentValue + change;
    
    newValue = Math.max(this.minValue, Math.min(this.maxValue, newValue));
    
    return Math.round(newValue * 100) / 100;
  }

  getState() {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      sensorType: this.sensorType,
      location: this.location,
      value: this.currentValue,
      unit: this.unit,
      minValue: this.minValue,
      maxValue: this.maxValue,
      enabled: this.enabled,
      lastUpdate: this.lastUpdate,
      interval: this.interval
    };
  }

  getHistory(limit = 50) {
    return this.readingHistory.slice(-limit);
  }

  getAverage(minutes = 5) {
    const cutoff = Date.now() - minutes * 60 * 1000;
    const recentReadings = this.readingHistory.filter(r => r.timestamp > cutoff);
    
    if (recentReadings.length === 0) return this.currentValue;
    
    return recentReadings.reduce((sum, r) => sum + r.value, 0) / recentReadings.length;
  }

  getTrend(minutes = 10) {
    const cutoff = Date.now() - minutes * 60 * 1000;
    const recentReadings = this.readingHistory.filter(r => r.timestamp > cutoff);
    
    if (recentReadings.length < 2) return { trend: 'unknown', rate: 0 };
    
    const firstValue = recentReadings[0].value;
    const lastValue = recentReadings[recentReadings.length - 1].value;
    const rate = (lastValue - firstValue) / recentReadings.length;
    
    let trend = 'stable';
    if (rate > 0.5) trend = 'rising';
    else if (rate < -0.5) trend = 'falling';
    
    return {
      trend,
      rate,
      startValue: firstValue,
      endValue: lastValue
    };
  }

  setValue(value) {
    this.currentValue = Math.max(this.minValue, Math.min(this.maxValue, value));
    this.lastUpdate = Date.now();
    this.emit('manual_update', this.getState());
    return this.currentValue;
  }
}

class TemperatureSensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'temperature',
      unit: '°C',
      minValue: sensorInfo.minValue || 10,
      maxValue: sensorInfo.maxValue || 35,
      variance: sensorInfo.variance || 0.5,
      initialValue: sensorInfo.initialValue || 22
    });
  }
}

class HumiditySensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'humidity',
      unit: '%',
      minValue: sensorInfo.minValue || 20,
      maxValue: sensorInfo.maxValue || 80,
      variance: sensorInfo.variance || 2,
      initialValue: sensorInfo.initialValue || 50
    });
  }
}

class MotionSensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'motion',
      unit: 'boolean',
      minValue: 0,
      maxValue: 1,
      variance: 0,
      initialValue: 0,
      interval: sensorInfo.interval || 1000
    });
    this.sensitivity = sensorInfo.sensitivity || 0.3;
    this.motionTimeout = sensorInfo.motionTimeout || 5000;
    this.lastMotionTime = 0;
  }

  generateReading() {
    const now = Date.now();
    
    if (this.currentValue === 1 && (now - this.lastMotionTime) < this.motionTimeout) {
      return 1;
    }
    
    if (Math.random() < this.sensitivity) {
      this.lastMotionTime = now;
      return 1;
    }
    
    return 0;
  }

  triggerMotion() {
    this.lastMotionTime = Date.now();
    this.currentValue = 1;
    this.emit('motion_detected', this.getState());
    return this.currentValue;
  }
}

class LightSensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'light',
      unit: 'lux',
      minValue: sensorInfo.minValue || 0,
      maxValue: sensorInfo.maxValue || 10000,
      variance: sensorInfo.variance || 50,
      initialValue: sensorInfo.initialValue || 500
    });
  }

  generateReading() {
    const now = new Date();
    const hour = now.getHours();
    
    let baseValue;
    if (hour >= 6 && hour < 18) {
      baseValue = 5000 + (hour - 12) * (hour - 12) * (-100) + 2000;
    } else {
      baseValue = 50;
    }

    const variance = baseValue * 0.1;
    const randomVariation = (Math.random() * variance * 2) - variance;
    
    let newValue = baseValue + randomVariation;
    newValue = Math.max(this.minValue, Math.min(this.maxValue, newValue));
    
    return Math.round(newValue);
  }
}

class PowerSensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'power',
      unit: 'W',
      minValue: sensorInfo.minValue || 0,
      maxValue: sensorInfo.maxValue || 5000,
      variance: sensorInfo.variance || 10,
      initialValue: sensorInfo.initialValue || 0
    });
    this.monitoredDeviceId = sensorInfo.monitoredDeviceId;
    this.deviceStatus = 'off';
  }

  setDeviceStatus(status, power = 0) {
    this.deviceStatus = status;
    if (status === 'on') {
      this.currentValue = power || 100;
    } else {
      this.currentValue = 0;
    }
    this.lastUpdate = Date.now();
    this.emit('power_update', this.getState());
  }

  generateReading() {
    if (this.deviceStatus === 'off') {
      return Math.random() * 5;
    }
    
    const baseValue = this.currentValue;
    const variance = baseValue * 0.05;
    const randomVariation = (Math.random() * variance * 2) - variance;
    
    return Math.max(0, Math.round(baseValue + randomVariation));
  }
}

class OccupancySensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'occupancy',
      unit: 'count',
      minValue: 0,
      maxValue: 10,
      variance: 0,
      initialValue: 0,
      interval: sensorInfo.interval || 2000
    });
    this.occupancyCount = 0;
    this.occupancyTimeout = sensorInfo.occupancyTimeout || 30000;
    this.lastOccupancyTime = 0;
  }

  generateReading() {
    const now = Date.now();
    
    if (this.occupancyCount > 0 && (now - this.lastOccupancyTime) > this.occupancyTimeout) {
      this.occupancyCount = Math.max(0, this.occupancyCount - 1);
    }
    
    if (Math.random() < 0.1 && this.occupancyCount < this.maxValue) {
      this.occupancyCount++;
      this.lastOccupancyTime = now;
    }
    
    return this.occupancyCount;
  }

  setOccupancy(count) {
    this.occupancyCount = Math.max(0, Math.min(this.maxValue, count));
    this.lastOccupancyTime = Date.now();
    this.currentValue = this.occupancyCount;
    this.emit('occupancy_change', this.getState());
    return this.occupancyCount;
  }

  addPerson() {
    return this.setOccupancy(this.occupancyCount + 1);
  }

  removePerson() {
    return this.setOccupancy(this.occupancyCount - 1);
  }
}

class CO2Sensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'co2',
      unit: 'ppm',
      minValue: sensorInfo.minValue || 400,
      maxValue: sensorInfo.maxValue || 2000,
      variance: sensorInfo.variance || 20,
      initialValue: sensorInfo.initialValue || 450
    });
  }
}

class AirQualitySensor extends BaseSensor {
  constructor(sensorInfo) {
    super({
      ...sensorInfo,
      type: 'sensor',
      sensorType: 'air_quality',
      unit: 'AQI',
      minValue: sensorInfo.minValue || 0,
      maxValue: sensorInfo.maxValue || 500,
      variance: sensorInfo.variance || 5,
      initialValue: sensorInfo.initialValue || 50
    });
  }

  getCategory() {
    const value = this.currentValue;
    if (value <= 50) return 'Good';
    if (value <= 100) return 'Moderate';
    if (value <= 150) return 'Unhealthy for Sensitive';
    if (value <= 200) return 'Unhealthy';
    if (value <= 300) return 'Very Unhealthy';
    return 'Hazardous';
  }
}

module.exports = {
  BaseSensor,
  TemperatureSensor,
  HumiditySensor,
  MotionSensor,
  LightSensor,
  PowerSensor,
  OccupancySensor,
  CO2Sensor,
  AirQualitySensor
};
