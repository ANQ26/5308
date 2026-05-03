const EventEmitter = require('events');

class BaseDevice extends EventEmitter {
  constructor(deviceInfo) {
    super();
    this.id = deviceInfo.id;
    this.name = deviceInfo.name;
    this.type = deviceInfo.type;
    this.location = deviceInfo.location;
    this.powerRating = deviceInfo.powerRating || 0;
    this.status = deviceInfo.status || 'off';
    this.connected = true;
    this.lastUpdate = Date.now();
    
    this.state = {
      ...deviceInfo.initialState
    };
    
    this.powerConsumption = 0;
    this.energyConsumed = 0;
    this.operationTime = 0;
    this.startTime = null;
  }

  turnOn() {
    if (this.status !== 'on') {
      this.status = 'on';
      this.startTime = Date.now();
      this.updatePowerConsumption();
      this.lastUpdate = Date.now();
      this.emit('state:changed', {
        id: this.id,
        type: this.type,
        status: this.status,
        timestamp: Date.now()
      });
    }
    return this.getState();
  }

  turnOff() {
    if (this.status !== 'off') {
      const previousStatus = this.status;
      this.status = 'off';
      
      if (this.startTime && previousStatus === 'on') {
        this.operationTime += Date.now() - this.startTime;
        const hours = (Date.now() - this.startTime) / (1000 * 60 * 60);
        this.energyConsumed += (this.powerRating / 1000) * hours;
      }
      
      this.updatePowerConsumption();
      this.lastUpdate = Date.now();
      this.emit('state:changed', {
        id: this.id,
        type: this.type,
        status: this.status,
        timestamp: Date.now()
      });
    }
    return this.getState();
  }

  toggle() {
    if (this.status === 'on') {
      return this.turnOff();
    } else {
      return this.turnOn();
    }
  }

  updatePowerConsumption() {
    if (this.status === 'on') {
      this.powerConsumption = this.calculateCurrentPower();
    } else {
      this.powerConsumption = this.getStandbyPower();
    }
  }

  calculateCurrentPower() {
    return this.powerRating;
  }

  getStandbyPower() {
    return this.powerRating * 0.05;
  }

  getState() {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      location: this.location,
      status: this.status,
      connected: this.connected,
      powerRating: this.powerRating,
      powerConsumption: this.powerConsumption,
      energyConsumed: this.energyConsumed,
      operationTime: this.operationTime,
      state: { ...this.state },
      lastUpdate: this.lastUpdate
    };
  }

  updateState(updates) {
    this.state = {
      ...this.state,
      ...updates
    };
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    return this.getState();
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'turn_on':
        return this.turnOn();
      case 'turn_off':
        return this.turnOff();
      case 'toggle':
        return this.toggle();
      default:
        return this.getState();
    }
  }

  getCarbonFootprint(carbonIntensity = 400) {
    const co2Grams = this.energyConsumed * carbonIntensity;
    return {
      energyKwh: this.energyConsumed,
      co2Kg: co2Grams / 1000,
      carbonIntensity,
      unit: 'kg CO2'
    };
  }

  tick() {
    if (this.status === 'on' && this.startTime) {
      const currentTime = Date.now();
      const elapsedMs = currentTime - this.lastUpdate;
      const elapsedHours = elapsedMs / (1000 * 60 * 60);
      this.energyConsumed += (this.powerConsumption / 1000) * elapsedHours;
    }
    this.lastUpdate = Date.now();
  }
}

module.exports = BaseDevice;
