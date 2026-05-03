const EventEmitter = require('events');

class LocalController extends EventEmitter {
  constructor(deviceManager, dataCollector) {
    super();
    this.deviceManager = deviceManager;
    this.dataCollector = dataCollector;
    this.automationRules = [];
    this.controlHistory = [];
  }

  addAutomationRule(rule) {
    const ruleWithId = {
      id: `rule_${Date.now()}`,
      ...rule,
      enabled: true,
      lastTriggered: null,
      triggerCount: 0
    };
    
    this.automationRules.push(ruleWithId);
    this.emit('rule:added', ruleWithId);
    return ruleWithId;
  }

  removeAutomationRule(ruleId) {
    const index = this.automationRules.findIndex(r => r.id === ruleId);
    if (index !== -1) {
      const removed = this.automationRules.splice(index, 1)[0];
      this.emit('rule:removed', ruleId);
      return removed;
    }
    return null;
  }

  toggleRule(ruleId, enabled) {
    const rule = this.automationRules.find(r => r.id === ruleId);
    if (rule) {
      rule.enabled = enabled;
      this.emit('rule:updated', rule);
      return rule;
    }
    return null;
  }

  evaluateAllRules() {
    const triggeredRules = [];
    
    this.automationRules.forEach(rule => {
      if (!rule.enabled) return;
      
      if (this.shouldRuleTrigger(rule)) {
        this.executeRule(rule);
        triggeredRules.push(rule.id);
      }
    });

    return triggeredRules;
  }

  shouldRuleTrigger(rule) {
    const conditions = rule.conditions;
    let allMet = true;

    for (const condition of conditions) {
      if (!this.evaluateCondition(condition)) {
        allMet = false;
        break;
      }
    }

    if (allMet && rule.cooldown) {
      const now = Date.now();
      if (rule.lastTriggered && (now - rule.lastTriggered) < rule.cooldown) {
        return false;
      }
    }

    return allMet;
  }

  evaluateCondition(condition) {
    switch (condition.type) {
      case 'sensor':
        return this.evaluateSensorCondition(condition);
      case 'time':
        return this.evaluateTimeCondition(condition);
      case 'device_status':
        return this.evaluateDeviceStatusCondition(condition);
      case 'carbon_intensity':
        return this.evaluateCarbonCondition(condition);
      default:
        return false;
    }
  }

  evaluateSensorCondition(condition) {
    const { sensorId, operator, threshold } = condition;
    const reading = this.dataCollector.getLatestSensorReading(sensorId);
    
    if (!reading) return false;

    switch (operator) {
      case '>':
        return reading.value > threshold;
      case '<':
        return reading.value < threshold;
      case '>=':
        return reading.value >= threshold;
      case '<=':
        return reading.value <= threshold;
      case '==':
        return reading.value === threshold;
      case '!=':
        return reading.value !== threshold;
      default:
        return false;
    }
  }

  evaluateTimeCondition(condition) {
    const { operator, timeValue } = condition;
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    
    const [hours, minutes] = timeValue.split(':').map(Number);
    const targetMinutes = hours * 60 + minutes;

    switch (operator) {
      case 'after':
        return currentMinutes >= targetMinutes;
      case 'before':
        return currentMinutes < targetMinutes;
      case 'between':
        if (!Array.isArray(timeValue)) return false;
        const [start, end] = timeValue;
        const [startH, startM] = start.split(':').map(Number);
        const [endH, endM] = end.split(':').map(Number);
        const startMin = startH * 60 + startM;
        const endMin = endH * 60 + endM;
        return currentMinutes >= startMin && currentMinutes <= endMin;
      default:
        return false;
    }
  }

  evaluateDeviceStatusCondition(condition) {
    const { deviceId, expectedStatus } = condition;
    const device = this.deviceManager.getDevice(deviceId);
    
    if (!device) return false;
    return device.status === expectedStatus;
  }

  evaluateCarbonCondition(condition) {
    const { operator, threshold } = condition;
    const currentCarbon = this.getCurrentCarbonIntensity();
    
    if (currentCarbon === null) return false;

    switch (operator) {
      case 'high':
        return currentCarbon > threshold;
      case 'low':
        return currentCarbon < threshold;
      default:
        return false;
    }
  }

  getCurrentCarbonIntensity() {
    return this.currentCarbonIntensity || null;
  }

  setCarbonIntensity(intensity) {
    this.currentCarbonIntensity = intensity;
  }

  executeRule(rule) {
    rule.lastTriggered = Date.now();
    rule.triggerCount++;

    rule.actions.forEach(action => {
      this.executeAction(action);
    });

    this.emit('rule:executed', {
      ruleId: rule.id,
      ruleName: rule.name,
      timestamp: Date.now()
    });
  }

  executeAction(action) {
    const { deviceId, actionType, parameters } = action;

    try {
      const result = this.deviceManager.controlDevice(deviceId, {
        action: actionType,
        ...parameters
      });

      this.controlHistory.push({
        ...result,
        actionType,
        parameters
      });

      if (this.controlHistory.length > 100) {
        this.controlHistory.shift();
      }

      return result;
    } catch (error) {
      console.error(`Action execution failed: ${error.message}`);
      return null;
    }
  }

  createComfortMode(roomId, targetTemp) {
    return {
      name: `Comfort Mode - ${roomId}`,
      conditions: [
        {
          type: 'sensor',
          sensorId: this.findSensorByRoomAndType(roomId, 'temperature'),
          operator: '<',
          threshold: targetTemp
        }
      ],
      actions: [
        {
          deviceId: this.findDeviceByRoomAndType(roomId, 'air_conditioner'),
          actionType: 'set_temperature',
          parameters: { temperature: targetTemp }
        }
      ],
      cooldown: 60000
    };
  }

  createEcoMode(roomId) {
    return {
      name: `Eco Mode - ${roomId}`,
      conditions: [
        {
          type: 'carbon_intensity',
          operator: 'high',
          threshold: 300
        }
      ],
      actions: [
        {
          deviceId: this.findDeviceByRoomAndType(roomId, 'air_conditioner'),
          actionType: 'set_eco_mode',
          parameters: { enabled: true }
        }
      ],
      cooldown: 300000
    };
  }

  findSensorByRoomAndType(roomId, sensorType) {
    const sensors = this.deviceManager.getAllDevices().filter(d => 
      d.type === 'sensor' && 
      d.sensorType === sensorType && 
      d.location === roomId
    );
    return sensors.length > 0 ? sensors[0].id : null;
  }

  findDeviceByRoomAndType(roomId, deviceType) {
    const devices = this.deviceManager.getAllDevices().filter(d => 
      d.type === deviceType && d.location === roomId
    );
    return devices.length > 0 ? devices[0].id : null;
  }

  getControlHistory(limit = 20) {
    return this.controlHistory.slice(-limit);
  }
}

module.exports = LocalController;
