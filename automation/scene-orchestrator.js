const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');

class SceneOrchestrator extends EventEmitter {
  constructor(deviceManager, localController) {
    super();
    this.deviceManager = deviceManager;
    this.localController = localController;
    this.scenes = new Map();
    this.activeScene = null;
    this.sceneHistory = [];
    this.scheduledScenes = [];
  }

  createScene(sceneDefinition) {
    const sceneId = uuidv4();
    const scene = {
      id: sceneId,
      name: sceneDefinition.name,
      description: sceneDefinition.description || '',
      type: sceneDefinition.type || 'custom',
      icon: sceneDefinition.icon || 'scene',
      actions: sceneDefinition.actions || [],
      conditions: sceneDefinition.conditions || [],
      triggers: sceneDefinition.triggers || [],
      enabled: sceneDefinition.enabled !== false,
      priority: sceneDefinition.priority || 0,
      createdAt: Date.now(),
      lastExecuted: null,
      executionCount: 0,
      tags: sceneDefinition.tags || [],
      roomId: sceneDefinition.roomId
    };

    this.scenes.set(sceneId, scene);
    this.emit('scene:created', scene);
    return scene;
  }

  updateScene(sceneId, updates) {
    const scene = this.scenes.get(sceneId);
    if (!scene) {
      throw new Error(`Scene ${sceneId} not found`);
    }

    const updatedScene = {
      ...scene,
      ...updates,
      id: sceneId,
      createdAt: scene.createdAt
    };

    this.scenes.set(sceneId, updatedScene);
    this.emit('scene:updated', updatedScene);
    return updatedScene;
  }

  deleteScene(sceneId) {
    const scene = this.scenes.get(sceneId);
    if (!scene) {
      return false;
    }

    this.scenes.delete(sceneId);
    this.emit('scene:deleted', sceneId);
    return true;
  }

  getScene(sceneId) {
    return this.scenes.get(sceneId);
  }

  getAllScenes() {
    return Array.from(this.scenes.values());
  }

  getScenesByType(type) {
    return Array.from(this.scenes.values()).filter(s => s.type === type);
  }

  getScenesByRoom(roomId) {
    return Array.from(this.scenes.values()).filter(s => s.roomId === roomId);
  }

  async executeScene(sceneId, context = {}) {
    const scene = this.scenes.get(sceneId);
    if (!scene) {
      throw new Error(`Scene ${sceneId} not found`);
    }

    if (!scene.enabled) {
      throw new Error(`Scene ${sceneId} is disabled`);
    }

    if (scene.conditions.length > 0) {
      const allConditionsMet = await this.evaluateConditions(scene.conditions, context);
      if (!allConditionsMet) {
        this.emit('scene:skipped', { sceneId, reason: 'Conditions not met' });
        return { success: false, reason: 'Conditions not met' };
      }
    }

    this.emit('scene:executing', { sceneId, scene });

    const executionResults = [];
    const orderedActions = this.orderActionsByPriority(scene.actions);

    for (const action of orderedActions) {
      try {
        const result = await this.executeAction(action, context);
        executionResults.push({
          action,
          success: true,
          result,
          timestamp: Date.now()
        });
      } catch (error) {
        executionResults.push({
          action,
          success: false,
          error: error.message,
          timestamp: Date.now()
        });

        if (action.failOnError) {
          this.emit('scene:failed', { sceneId, error: error.message, results: executionResults });
          return {
            success: false,
            error: error.message,
            partialResults: executionResults
          };
        }
      }
    }

    scene.lastExecuted = Date.now();
    scene.executionCount++;
    this.activeScene = sceneId;

    this.sceneHistory.push({
      sceneId,
      sceneName: scene.name,
      timestamp: Date.now(),
      results: executionResults,
      context
    });

    if (this.sceneHistory.length > 100) {
      this.sceneHistory.shift();
    }

    this.emit('scene:executed', {
      sceneId,
      scene,
      results: executionResults,
      context
    });

    const successCount = executionResults.filter(r => r.success).length;
    const totalCount = executionResults.length;

    return {
      success: successCount === totalCount,
      sceneId,
      sceneName: scene.name,
      results: executionResults,
      summary: {
        total: totalCount,
        succeeded: successCount,
        failed: totalCount - successCount
      }
    };
  }

  orderActionsByPriority(actions) {
    return [...actions].sort((a, b) => (a.priority || 0) - (b.priority || 0));
  }

  async evaluateConditions(conditions, context) {
    for (const condition of conditions) {
      const result = await this.evaluateSingleCondition(condition, context);
      if (!result) {
        return false;
      }
    }
    return true;
  }

  async evaluateSingleCondition(condition, context) {
    switch (condition.type) {
      case 'time':
        return this.evaluateTimeCondition(condition);
      case 'sensor':
        return this.evaluateSensorCondition(condition, context);
      case 'device_status':
        return this.evaluateDeviceStatusCondition(condition);
      case 'carbon_intensity':
        return this.evaluateCarbonCondition(condition, context);
      case 'user_presence':
        return this.evaluatePresenceCondition(condition, context);
      default:
        return true;
    }
  }

  evaluateTimeCondition(condition) {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    if (condition.operator === 'between') {
      const [start, end] = condition.value;
      const [startH, startM] = start.split(':').map(Number);
      const [endH, endM] = end.split(':').map(Number);
      const startMin = startH * 60 + startM;
      const endMin = endH * 60 + endM;
      
      if (startMin <= endMin) {
        return currentMinutes >= startMin && currentMinutes <= endMin;
      } else {
        return currentMinutes >= startMin || currentMinutes <= endMin;
      }
    }

    if (condition.operator === 'before') {
      const [h, m] = condition.value.split(':').map(Number);
      return currentMinutes < h * 60 + m;
    }

    if (condition.operator === 'after') {
      const [h, m] = condition.value.split(':').map(Number);
      return currentMinutes >= h * 60 + m;
    }

    return true;
  }

  evaluateSensorCondition(condition, context) {
    const { sensorId, operator, threshold } = condition;
    const sensors = this.deviceManager.getDevicesByType('sensor');
    const sensor = sensors.find(s => s.id === sensorId);

    if (!sensor) return false;

    const reading = context.sensorData?.[sensorId] || null;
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

  evaluateDeviceStatusCondition(condition) {
    const { deviceId, expectedStatus } = condition;
    const device = this.deviceManager.getDevice(deviceId);
    
    if (!device) return false;
    return device.status === expectedStatus;
  }

  evaluateCarbonCondition(condition, context) {
    const { operator, threshold } = condition;
    const intensity = context.carbonIntensity;
    
    if (!intensity) return false;

    switch (operator) {
      case 'high':
        return intensity > threshold;
      case 'low':
        return intensity < threshold;
      case 'range':
        return intensity >= threshold.min && intensity <= threshold.max;
      default:
        return false;
    }
  }

  evaluatePresenceCondition(condition, context) {
    const { roomId, expected } = condition;
    const occupancy = context.roomStates?.[roomId]?.occupied;
    
    return occupancy === expected;
  }

  async executeAction(action, context) {
    const { deviceId, actionType, parameters, delay, duration } = action;

    if (delay && delay > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    let result;
    switch (actionType) {
      case 'turn_on':
        result = this.deviceManager.controlDevice(deviceId, { action: 'turn_on' });
        break;
      case 'turn_off':
        result = this.deviceManager.controlDevice(deviceId, { action: 'turn_off' });
        break;
      case 'toggle':
        const device = this.deviceManager.getDevice(deviceId);
        const toggleAction = device.status === 'on' ? 'turn_off' : 'turn_on';
        result = this.deviceManager.controlDevice(deviceId, { action: toggleAction });
        break;
      case 'set_temperature':
        result = this.deviceManager.controlDevice(deviceId, {
          action: 'set_temperature',
          temperature: parameters.temperature
        });
        break;
      case 'set_brightness':
        result = this.deviceManager.controlDevice(deviceId, {
          action: 'set_brightness',
          brightness: parameters.brightness
        });
        break;
      case 'set_mode':
        result = this.deviceManager.controlDevice(deviceId, {
          action: 'set_mode',
          mode: parameters.mode
        });
        break;
      case 'custom':
        result = this.deviceManager.controlDevice(deviceId, parameters);
        break;
      default:
        throw new Error(`Unknown action type: ${actionType}`);
    }

    if (duration && duration > 0) {
      setTimeout(() => {
        this.revertAction(action);
      }, duration);
    }

    return result;
  }

  revertAction(action) {
    const revertMap = {
      turn_on: 'turn_off',
      turn_off: 'turn_on'
    };

    const revertType = revertMap[action.actionType];
    if (revertType) {
      this.deviceManager.controlDevice(action.deviceId, { action: revertType });
      this.emit('action:reverted', { action, revertType });
    }
  }

  scheduleScene(sceneId, schedule) {
    const scheduledTask = {
      id: uuidv4(),
      sceneId,
      schedule: {
        type: schedule.type,
        cron: schedule.cron,
        time: schedule.time,
        days: schedule.days,
        once: schedule.once || false
      },
      enabled: true,
      createdAt: Date.now(),
      lastExecuted: null
    };

    this.scheduledScenes.push(scheduledTask);
    this.emit('scene:scheduled', scheduledTask);
    return scheduledTask;
  }

  removeScheduledScene(scheduleId) {
    const index = this.scheduledScenes.findIndex(s => s.id === scheduleId);
    if (index !== -1) {
      this.scheduledScenes.splice(index, 1);
      this.emit('scene:unscheduled', scheduleId);
      return true;
    }
    return false;
  }

  getScheduledScenes() {
    return [...this.scheduledScenes];
  }

  createDefaultScenes() {
    const defaultScenes = [
      {
        name: '回家模式',
        description: '到家时自动开启常用设备',
        type: 'presence',
        icon: 'home',
        actions: [
          { deviceId: null, actionType: 'turn_on', deviceType: 'light', roomId: 'living_room', priority: 1 },
          { deviceId: null, actionType: 'set_temperature', deviceType: 'air_conditioner', roomId: 'living_room', parameters: { temperature: 24 }, priority: 2 }
        ],
        triggers: [{ type: 'presence', event: 'arrive' }],
        tags: ['日常', '回家']
      },
      {
        name: '离家模式',
        description: '离家时关闭所有非必要设备',
        type: 'presence',
        icon: 'away',
        actions: [
          { deviceId: null, actionType: 'turn_off', deviceType: 'light', allRooms: true, priority: 1 },
          { deviceId: null, actionType: 'turn_off', deviceType: 'air_conditioner', allRooms: true, priority: 2 }
        ],
        triggers: [{ type: 'presence', event: 'leave' }],
        tags: ['日常', '离家', '节能']
      },
      {
        name: '睡眠模式',
        description: '准备睡眠时的场景',
        type: 'sleep',
        icon: 'moon',
        actions: [
          { deviceId: null, actionType: 'turn_off', deviceType: 'light', allRooms: true, priority: 1 },
          { deviceId: null, actionType: 'set_temperature', deviceType: 'air_conditioner', roomId: 'bedroom', parameters: { temperature: 28 }, priority: 2 },
          { deviceId: null, actionType: 'set_mode', deviceType: 'air_conditioner', roomId: 'bedroom', parameters: { mode: 'sleep' }, priority: 3 }
        ],
        conditions: [
          { type: 'time', operator: 'after', value: '21:00' }
        ],
        tags: ['睡眠', '夜间']
      },
      {
        name: '早晨唤醒',
        description: '早晨自动开启设备',
        type: 'wakeup',
        icon: 'sun',
        actions: [
          { deviceId: null, actionType: 'set_brightness', deviceType: 'light', roomId: 'bedroom', parameters: { brightness: 30 }, delay: 0, priority: 1 },
          { deviceId: null, actionType: 'set_brightness', deviceType: 'light', roomId: 'bedroom', parameters: { brightness: 60 }, delay: 60000, priority: 2 },
          { deviceId: null, actionType: 'set_temperature', deviceType: 'air_conditioner', roomId: 'bedroom', parameters: { temperature: 22 }, delay: 120000, priority: 3 }
        ],
        tags: ['早晨', '唤醒']
      },
      {
        name: '低碳模式',
        description: '高碳强度时段的节能模式',
        type: 'eco',
        icon: 'leaf',
        actions: [
          { deviceId: null, actionType: 'set_temperature', deviceType: 'air_conditioner', allRooms: true, parameters: { temperature: 26 }, priority: 1 },
          { deviceId: null, actionType: 'set_mode', deviceType: 'air_conditioner', allRooms: true, parameters: { mode: 'eco' }, priority: 2 }
        ],
        conditions: [
          { type: 'carbon_intensity', operator: 'high', threshold: 400 }
        ],
        tags: ['节能', '低碳']
      },
      {
        name: '影院模式',
        description: '观影时的场景',
        type: 'entertainment',
        icon: 'movie',
        actions: [
          { deviceId: null, actionType: 'set_brightness', deviceType: 'light', roomId: 'living_room', parameters: { brightness: 10 }, priority: 1 },
          { deviceId: null, actionType: 'turn_off', deviceType: 'light', roomId: 'other_rooms', priority: 2 }
        ],
        tags: ['娱乐', '影院']
      }
    ];

    defaultScenes.forEach(scene => {
      const created = this.createScene(scene);
      console.log(`Created default scene: ${created.name}`);
    });

    return this.getAllScenes();
  }

  getSceneHistory(limit = 20) {
    return this.sceneHistory.slice(-limit);
  }

  getActiveScene() {
    return this.activeScene ? this.getScene(this.activeScene) : null;
  }

  deactivateScene() {
    if (this.activeScene) {
      this.emit('scene:deactivated', { sceneId: this.activeScene });
      this.activeScene = null;
    }
  }
}

module.exports = SceneOrchestrator;
