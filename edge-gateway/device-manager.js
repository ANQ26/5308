const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');

class DeviceManager extends EventEmitter {
  constructor() {
    super();
    this.devices = new Map();
    this.deviceTypes = {
      LIGHT: 'light',
      AC: 'air_conditioner',
      REFRIGERATOR: 'refrigerator',
      WASHER: 'washing_machine',
      WATER_HEATER: 'water_heater',
      SENSOR: 'sensor'
    };
  }

  registerDevice(deviceInfo) {
    const deviceId = uuidv4();
    const device = {
      id: deviceId,
      ...deviceInfo,
      status: 'online',
      lastSeen: Date.now(),
      powerConsumption: deviceInfo.powerRating || 0,
      carbonFootprint: 0
    };
    
    this.devices.set(deviceId, device);
    this.emit('device:registered', device);
    return device;
  }

  updateDeviceStatus(deviceId, updates) {
    if (!this.devices.has(deviceId)) {
      throw new Error(`Device ${deviceId} not found`);
    }

    const device = this.devices.get(deviceId);
    const updatedDevice = {
      ...device,
      ...updates,
      lastSeen: Date.now()
    };
    
    this.devices.set(deviceId, updatedDevice);
    this.emit('device:updated', updatedDevice);
    return updatedDevice;
  }

  getDevice(deviceId) {
    return this.devices.get(deviceId);
  }

  getAllDevices() {
    return Array.from(this.devices.values());
  }

  getDevicesByType(deviceType) {
    return Array.from(this.devices.values()).filter(d => d.type === deviceType);
  }

  removeDevice(deviceId) {
    const device = this.devices.get(deviceId);
    if (device) {
      this.devices.delete(deviceId);
      this.emit('device:removed', deviceId);
      return true;
    }
    return false;
  }

  controlDevice(deviceId, controlCommand) {
    if (!this.devices.has(deviceId)) {
      throw new Error(`Device ${deviceId} not found`);
    }

    const device = this.devices.get(deviceId);
    const timestamp = Date.now();
    
    this.emit('device:control', {
      deviceId,
      command: controlCommand,
      timestamp
    });

    return {
      success: true,
      deviceId,
      command: controlCommand,
      timestamp
    };
  }

  calculateDeviceCarbon(deviceId, durationSeconds) {
    const device = this.devices.get(deviceId);
    if (!device) return 0;

    const powerKw = device.powerConsumption / 1000;
    const energyKwh = powerKw * (durationSeconds / 3600);
    
    return energyKwh;
  }

  getTotalPowerConsumption() {
    let total = 0;
    this.devices.forEach(device => {
      if (device.status === 'on') {
        total += device.powerConsumption;
      }
    });
    return total;
  }
}

module.exports = DeviceManager;
