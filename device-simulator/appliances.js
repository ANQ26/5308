const BaseDevice = require('./base-device');

class Light extends BaseDevice {
  constructor(deviceInfo) {
    super({
      ...deviceInfo,
      type: 'light'
    });
    this.state = {
      brightness: deviceInfo.initialState?.brightness || 100,
      colorTemp: deviceInfo.initialState?.colorTemp || 4000,
      color: deviceInfo.initialState?.color || 'white',
      ...this.state
    };
  }

  setBrightness(level) {
    if (level < 0 || level > 100) {
      throw new Error('Brightness must be between 0 and 100');
    }
    this.state.brightness = level;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    if (level === 0 && this.status === 'on') {
      this.turnOff();
    } else if (level > 0 && this.status === 'off') {
      this.turnOn();
    }
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  setColorTemp(temp) {
    if (temp < 2700 || temp > 6500) {
      throw new Error('Color temperature must be between 2700K and 6500K');
    }
    this.state.colorTemp = temp;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  setColor(color) {
    const validColors = ['white', 'warm_white', 'cool_white', 'red', 'green', 'blue', 'yellow', 'purple'];
    if (!validColors.includes(color)) {
      throw new Error(`Invalid color. Valid colors: ${validColors.join(', ')}`);
    }
    this.state.color = color;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  calculateCurrentPower() {
    return this.powerRating * (this.state.brightness / 100);
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'set_brightness':
        return this.setBrightness(parameters.brightness);
      case 'set_color_temp':
        return this.setColorTemp(parameters.colorTemp);
      case 'set_color':
        return this.setColor(parameters.color);
      default:
        return super.executeCommand(command);
    }
  }
}

class AirConditioner extends BaseDevice {
  constructor(deviceInfo) {
    super({
      ...deviceInfo,
      type: 'air_conditioner'
    });
    this.state = {
      mode: deviceInfo.initialState?.mode || 'cool',
      targetTemp: deviceInfo.initialState?.targetTemp || 24,
      currentTemp: deviceInfo.initialState?.currentTemp || 25,
      fanSpeed: deviceInfo.initialState?.fanSpeed || 'medium',
      ecoMode: deviceInfo.initialState?.ecoMode || false,
      sleepMode: deviceInfo.initialState?.sleepMode || false,
      swing: deviceInfo.initialState?.swing || false,
      ...this.state
    };
    this.compressorActive = false;
  }

  setMode(mode) {
    const validModes = ['cool', 'heat', 'dry', 'fan', 'auto'];
    if (!validModes.includes(mode)) {
      throw new Error(`Invalid mode. Valid modes: ${validModes.join(', ')}`);
    }
    this.state.mode = mode;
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

  setTargetTemp(temp) {
    if (temp < 16 || temp > 30) {
      throw new Error('Target temperature must be between 16°C and 30°C');
    }
    this.state.targetTemp = temp;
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

  setFanSpeed(speed) {
    const validSpeeds = ['low', 'medium', 'high', 'auto'];
    if (!validSpeeds.includes(speed)) {
      throw new Error(`Invalid fan speed. Valid speeds: ${validSpeeds.join(', ')}`);
    }
    this.state.fanSpeed = speed;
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

  setEcoMode(enabled) {
    this.state.ecoMode = enabled;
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

  setSleepMode(enabled) {
    this.state.sleepMode = enabled;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  setSwing(enabled) {
    this.state.swing = enabled;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  calculateCurrentPower() {
    if (this.state.mode === 'fan') {
      return this.powerRating * 0.3;
    }

    let power = this.powerRating;
    
    const tempDiff = Math.abs(this.state.targetTemp - this.state.currentTemp);
    if (tempDiff > 5) {
      power *= 1.2;
    } else if (tempDiff < 2) {
      power *= 0.6;
    }

    const fanMultipliers = { low: 0.7, medium: 1.0, high: 1.3, auto: 1.0 };
    power *= fanMultipliers[this.state.fanSpeed] || 1.0;

    if (this.state.ecoMode) {
      power *= 0.7;
    }

    if (this.state.sleepMode) {
      power *= 0.5;
    }

    return power;
  }

  tick() {
    super.tick();
    
    if (this.status === 'on' && this.state.mode !== 'fan') {
      const tempDiff = this.state.targetTemp - this.state.currentTemp;
      
      if (this.state.mode === 'cool') {
        if (this.state.currentTemp > this.state.targetTemp) {
          this.state.currentTemp = Math.max(
            this.state.targetTemp,
            this.state.currentTemp - 0.1
          );
          this.compressorActive = true;
        } else {
          this.compressorActive = false;
        }
      } else if (this.state.mode === 'heat') {
        if (this.state.currentTemp < this.state.targetTemp) {
          this.state.currentTemp = Math.min(
            this.state.targetTemp,
            this.state.currentTemp + 0.1
          );
          this.compressorActive = true;
        } else {
          this.compressorActive = false;
        }
      }
    }
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'set_temperature':
        return this.setTargetTemp(parameters.temperature);
      case 'set_mode':
        return this.setMode(parameters.mode);
      case 'set_fan_speed':
        return this.setFanSpeed(parameters.speed);
      case 'set_eco_mode':
        return this.setEcoMode(parameters.enabled);
      case 'set_sleep_mode':
        return this.setSleepMode(parameters.enabled);
      case 'set_swing':
        return this.setSwing(parameters.enabled);
      default:
        return super.executeCommand(command);
    }
  }
}

class Refrigerator extends BaseDevice {
  constructor(deviceInfo) {
    super({
      ...deviceInfo,
      type: 'refrigerator',
      status: 'on'
    });
    this.state = {
      fridgeTemp: deviceInfo.initialState?.fridgeTemp || 4,
      freezerTemp: deviceInfo.initialState?.freezerTemp || -18,
      targetFridgeTemp: deviceInfo.initialState?.targetFridgeTemp || 4,
      targetFreezerTemp: deviceInfo.initialState?.targetFreezerTemp || -18,
      ecoMode: deviceInfo.initialState?.ecoMode || false,
      doorOpen: deviceInfo.initialState?.doorOpen || false,
      superCool: deviceInfo.initialState?.superCool || false,
      superFreeze: deviceInfo.initialState?.superFreeze || false,
      ...this.state
    };
  }

  setFridgeTemp(temp) {
    if (temp < 1 || temp > 10) {
      throw new Error('Fridge temperature must be between 1°C and 10°C');
    }
    this.state.targetFridgeTemp = temp;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setFreezerTemp(temp) {
    if (temp < -25 || temp > -15) {
      throw new Error('Freezer temperature must be between -25°C and -15°C');
    }
    this.state.targetFreezerTemp = temp;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setEcoMode(enabled) {
    this.state.ecoMode = enabled;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  openDoor() {
    this.state.doorOpen = true;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  closeDoor() {
    this.state.doorOpen = false;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  setSuperCool(enabled) {
    this.state.superCool = enabled;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setSuperFreeze(enabled) {
    this.state.superFreeze = enabled;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  calculateCurrentPower() {
    let power = this.powerRating;
    
    const fridgeDiff = Math.abs(this.state.fridgeTemp - this.state.targetFridgeTemp);
    const freezerDiff = Math.abs(this.state.freezerTemp - this.state.targetFreezerTemp);
    
    if (fridgeDiff > 2 || freezerDiff > 3) {
      power *= 1.3;
    }

    if (this.state.doorOpen) {
      power *= 1.5;
    }

    if (this.state.ecoMode) {
      power *= 0.8;
    }

    if (this.state.superCool || this.state.superFreeze) {
      power *= 1.5;
    }

    return power;
  }

  tick() {
    super.tick();
    
    if (this.state.fridgeTemp < this.state.targetFridgeTemp - 0.5) {
      this.state.fridgeTemp = Math.min(
        this.state.targetFridgeTemp,
        this.state.fridgeTemp + 0.05
      );
    } else if (this.state.fridgeTemp > this.state.targetFridgeTemp + 0.5) {
      this.state.fridgeTemp = Math.max(
        this.state.targetFridgeTemp,
        this.state.fridgeTemp - 0.05
      );
    }

    if (this.state.freezerTemp < this.state.targetFreezerTemp - 1) {
      this.state.freezerTemp = Math.min(
        this.state.targetFreezerTemp,
        this.state.freezerTemp + 0.05
      );
    } else if (this.state.freezerTemp > this.state.targetFreezerTemp + 1) {
      this.state.freezerTemp = Math.max(
        this.state.targetFreezerTemp,
        this.state.freezerTemp - 0.05
      );
    }

    if (this.state.doorOpen) {
      this.state.fridgeTemp = Math.min(10, this.state.fridgeTemp + 0.1);
      this.state.freezerTemp = Math.min(-10, this.state.freezerTemp + 0.1);
    }
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'set_fridge_temp':
        return this.setFridgeTemp(parameters.temperature);
      case 'set_freezer_temp':
        return this.setFreezerTemp(parameters.temperature);
      case 'set_eco_mode':
        return this.setEcoMode(parameters.enabled);
      case 'open_door':
        return this.openDoor();
      case 'close_door':
        return this.closeDoor();
      case 'set_super_cool':
        return this.setSuperCool(parameters.enabled);
      case 'set_super_freeze':
        return this.setSuperFreeze(parameters.enabled);
      default:
        return super.executeCommand(command);
    }
  }
}

class WashingMachine extends BaseDevice {
  constructor(deviceInfo) {
    super({
      ...deviceInfo,
      type: 'washing_machine'
    });
    this.state = {
      program: deviceInfo.initialState?.program || 'cotton',
      temperature: deviceInfo.initialState?.temperature || 40,
      spinSpeed: deviceInfo.initialState?.spinSpeed || 1200,
      ecoMode: deviceInfo.initialState?.ecoMode || false,
      delayStart: deviceInfo.initialState?.delayStart || 0,
      remainingTime: deviceInfo.initialState?.remainingTime || 0,
      phase: deviceInfo.initialState?.phase || 'idle',
      doorLocked: deviceInfo.initialState?.doorLocked || false,
      ...this.state
    };
    this.programs = {
      cotton: { duration: 90, temp: 40 },
      synthetic: { duration: 75, temp: 30 },
      delicate: { duration: 60, temp: 30 },
      wool: { duration: 45, temp: 30 },
      quick: { duration: 30, temp: 30 },
      eco: { duration: 120, temp: 30 }
    };
  }

  setProgram(program) {
    if (!this.programs[program]) {
      throw new Error(`Invalid program. Valid programs: ${Object.keys(this.programs).join(', ')}`);
    }
    this.state.program = program;
    this.state.remainingTime = this.programs[program].duration;
    this.lastUpdate = Date.now();
    
    return this.getState();
  }

  setTemperature(temp) {
    const validTemps = [20, 30, 40, 50, 60, 90];
    if (!validTemps.includes(temp)) {
      throw new Error(`Invalid temperature. Valid temps: ${validTemps.join(', ')}`);
    }
    this.state.temperature = temp;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setSpinSpeed(speed) {
    const validSpeeds = [400, 600, 800, 1000, 1200, 1400, 1600, 0];
    if (!validSpeeds.includes(speed)) {
      throw new Error(`Invalid spin speed. Valid speeds: ${validSpeeds.join(', ')}`);
    }
    this.state.spinSpeed = speed;
    this.lastUpdate = Date.now();
    
    return this.getState();
  }

  setEcoMode(enabled) {
    this.state.ecoMode = enabled;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setDelayStart(minutes) {
    if (minutes < 0 || minutes > 720) {
      throw new Error('Delay start must be between 0 and 720 minutes');
    }
    this.state.delayStart = minutes;
    this.lastUpdate = Date.now();
    
    return this.getState();
  }

  start() {
    if (this.status === 'on') {
      this.state.phase = 'washing';
      this.state.doorLocked = true;
      this.state.remainingTime = this.programs[this.state.program]?.duration || 90;
      this.lastUpdate = Date.now();
      
      this.emit('state:changed', {
        id: this.id,
        type: this.type,
        state: this.state,
        timestamp: Date.now()
      });
    }
    return this.getState();
  }

  pause() {
    if (this.state.phase !== 'idle') {
      this.state.phase = 'paused';
      this.lastUpdate = Date.now();
      
      this.emit('state:changed', {
        id: this.id,
        type: this.type,
        state: this.state,
        timestamp: Date.now()
      });
    }
    return this.getState();
  }

  cancel() {
    this.state.phase = 'idle';
    this.state.doorLocked = false;
    this.state.remainingTime = 0;
    this.lastUpdate = Date.now();
    
    this.emit('state:changed', {
      id: this.id,
      type: this.type,
      state: this.state,
      timestamp: Date.now()
    });
    
    return this.getState();
  }

  calculateCurrentPower() {
    if (this.status === 'off' || this.state.phase === 'idle') {
      return this.getStandbyPower();
    }

    let power = this.powerRating;
    
    if (this.state.phase === 'heating') {
      power *= 2.5;
    } else if (this.state.phase === 'spinning') {
      power *= 1.5;
    }

    if (this.state.ecoMode) {
      power *= 0.8;
    }

    return power;
  }

  tick() {
    super.tick();
    
    if (this.state.phase !== 'idle' && this.state.phase !== 'paused') {
      this.state.remainingTime = Math.max(0, this.state.remainingTime - 1);
      
      const phases = ['washing', 'rinsing', 'spinning', 'complete'];
      const totalDuration = this.programs[this.state.program]?.duration || 90;
      const progress = (totalDuration - this.state.remainingTime) / totalDuration;
      
      if (progress < 0.4) {
        this.state.phase = 'washing';
      } else if (progress < 0.7) {
        this.state.phase = 'rinsing';
      } else if (progress < 1) {
        this.state.phase = 'spinning';
      } else {
        this.state.phase = 'complete';
        this.state.doorLocked = false;
      }
    }
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'set_program':
        return this.setProgram(parameters.program);
      case 'set_temperature':
        return this.setTemperature(parameters.temperature);
      case 'set_spin_speed':
        return this.setSpinSpeed(parameters.speed);
      case 'set_eco_mode':
        return this.setEcoMode(parameters.enabled);
      case 'set_delay_start':
        return this.setDelayStart(parameters.minutes);
      case 'start':
        return this.start();
      case 'pause':
        return this.pause();
      case 'cancel':
        return this.cancel();
      default:
        return super.executeCommand(command);
    }
  }
}

class WaterHeater extends BaseDevice {
  constructor(deviceInfo) {
    super({
      ...deviceInfo,
      type: 'water_heater'
    });
    this.state = {
      targetTemp: deviceInfo.initialState?.targetTemp || 50,
      currentTemp: deviceInfo.initialState?.currentTemp || 40,
      ecoMode: deviceInfo.initialState?.ecoMode || false,
      booster: deviceInfo.initialState?.booster || false,
      heatingActive: deviceInfo.initialState?.heatingActive || false,
      scheduledStart: deviceInfo.initialState?.scheduledStart || null,
      ...this.state
    };
  }

  setTargetTemp(temp) {
    if (temp < 35 || temp > 75) {
      throw new Error('Target temperature must be between 35°C and 75°C');
    }
    this.state.targetTemp = temp;
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setEcoMode(enabled) {
    this.state.ecoMode = enabled;
    if (enabled) {
      this.state.targetTemp = Math.min(45, this.state.targetTemp);
    }
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  setBooster(enabled) {
    this.state.booster = enabled;
    if (enabled) {
      this.state.targetTemp = 65;
    }
    this.lastUpdate = Date.now();
    this.updatePowerConsumption();
    
    return this.getState();
  }

  scheduleStart(timeString) {
    this.state.scheduledStart = timeString;
    this.lastUpdate = Date.now();
    
    return this.getState();
  }

  cancelSchedule() {
    this.state.scheduledStart = null;
    this.lastUpdate = Date.now();
    
    return this.getState();
  }

  calculateCurrentPower() {
    if (this.status === 'off' || !this.state.heatingActive) {
      return this.getStandbyPower();
    }

    let power = this.powerRating;
    
    if (this.state.booster) {
      power *= 1.5;
    }

    if (this.state.ecoMode) {
      power *= 0.8;
    }

    return power;
  }

  tick() {
    super.tick();
    
    if (this.status === 'on') {
      if (this.state.currentTemp < this.state.targetTemp - 2) {
        this.state.heatingActive = true;
        this.state.currentTemp = Math.min(
          this.state.targetTemp,
          this.state.currentTemp + 0.5
        );
      } else if (this.state.currentTemp >= this.state.targetTemp) {
        this.state.heatingActive = false;
      }

      if (!this.state.heatingActive) {
        this.state.currentTemp = Math.max(
          this.state.targetTemp - 10,
          this.state.currentTemp - 0.1
        );
      }
    }
  }

  executeCommand(command) {
    const { action, parameters } = command;
    
    switch (action) {
      case 'set_temperature':
        return this.setTargetTemp(parameters.temperature);
      case 'set_eco_mode':
        return this.setEcoMode(parameters.enabled);
      case 'set_booster':
        return this.setBooster(parameters.enabled);
      case 'schedule_start':
        return this.scheduleStart(parameters.time);
      case 'cancel_schedule':
        return this.cancelSchedule();
      default:
        return super.executeCommand(command);
    }
  }
}

module.exports = {
  Light,
  AirConditioner,
  Refrigerator,
  WashingMachine,
  WaterHeater
};
