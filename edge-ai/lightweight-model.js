const EventEmitter = require('events');
const axios = require('axios');

class LightweightModel extends EventEmitter {
  constructor() {
    super();
    this.modelReady = false;
    this.modelCache = new Map();
    this.knowledgeBase = this.initializeKnowledgeBase();
    this.inferenceCount = 0;
    this.cloudModelEndpoint = process.env.CLOUD_MODEL_ENDPOINT || null;
  }

  initializeKnowledgeBase() {
    return {
      deviceTypes: {
        air_conditioner: {
          ecoTips: [
            '将温度提高1°C可节省约10%的能耗',
            '建议在高碳强度时段将温度提高2-3°C',
            '夜间睡眠模式可将温度提高1-2°C',
            '定期清洁滤网可提高能效20%'
          ],
          optimalTemp: {
            summer: 26,
            winter: 20,
            sleep: 28
          }
        },
        light: {
          ecoTips: [
            'LED灯泡比白炽灯节能75%',
            '无人时自动关闭可节省大量能耗',
            '充分利用自然光可减少照明需求',
            '调光可在不影响使用的情况下节能'
          ],
          brightnessLevels: {
            high: 100,
            medium: 60,
            low: 30,
            ambient: 10
          }
        },
        water_heater: {
          ecoTips: [
            '将水温降低5°C可节省约15%的能耗',
            '低峰时段（通常夜间）加热更环保',
            '使用保温功能可减少重复加热',
            '定期除垢可提高加热效率'
          ],
          optimalTemp: 50,
          ecoTemp: 45
        },
        washing_machine: {
          ecoTips: [
            '冷水洗涤可节省90%的加热能耗',
            '满载运行效率更高',
            '选择快洗模式可节省时间和能源',
            '低峰时段运行可减少碳足迹'
          ],
          ecoModes: ['eco_cold', 'quick_wash', 'delay_start']
        },
        refrigerator: {
          ecoTips: [
            '将温度设置为3-5°C（冷藏）和-18°C（冷冻）',
            '避免频繁开关门',
            '定期除霜可提高能效',
            '保持通风口畅通'
          ],
          optimalTemps: {
            fridge: 4,
            freezer: -18
          }
        }
      },
      carbonIntensity: {
        very_low: { max: 200, label: '非常低', action: '适合使用高能耗设备' },
        low: { max: 300, label: '低', action: '适合正常使用' },
        moderate: { max: 400, label: '中等', action: '建议适度节能' },
        high: { max: 500, label: '高', action: '建议减少非必要用电' },
        very_high: { max: Infinity, label: '非常高', action: '建议仅使用必要设备' }
      },
      timeSlots: {
        peak: { hours: [7, 11, 17, 22], label: '高峰时段', carbonMultiplier: 1.3 },
        off_peak: { hours: [22, 6], label: '低谷时段', carbonMultiplier: 0.7 },
        mid_peak: { hours: [11, 17], label: '平峰时段', carbonMultiplier: 1.0 }
      }
    };
  }

  async initialize() {
    console.log('Initializing lightweight AI model...');
    
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    this.modelReady = true;
    this.emit('model:ready');
    console.log('Lightweight AI model ready');
    
    return true;
  }

  generateCarbonOptimizationProposal(context) {
    if (!this.modelReady) {
      throw new Error('Model not ready');
    }

    this.inferenceCount++;
    
    const { carbonIntensity, devices, roomStates, userPreferences, timeOfDay } = context;
    
    const intensityLevel = this.getIntensityLevel(carbonIntensity?.value || 300);
    const proposals = [];

    if (devices) {
      const highPowerDevices = devices.filter(d => 
        d.powerRating > 500 && d.status === 'on'
      );

      if (intensityLevel === 'high' || intensityLevel === 'very_high') {
        highPowerDevices.forEach(device => {
          const tips = this.getDeviceTips(device.type);
          proposals.push({
            type: 'device_optimization',
            deviceId: device.id,
            deviceName: device.name,
            deviceType: device.type,
            priority: 'high',
            currentStatus: device.status,
            recommendations: [
              {
                action: 'delay_usage',
                description: `当前碳强度${intensityLevel === 'very_high' ? '非常高' : '较高'}，建议延迟使用`,
                estimatedSavings: this.estimateCarbonSavings(device, 60)
              },
              {
                action: 'reduce_power',
                description: tips[0] || '降低设备功率',
                estimatedSavings: this.estimateCarbonSavings(device, 30)
              }
            ]
          });
        });
      }
    }

    if (roomStates) {
      Object.entries(roomStates).forEach(([roomId, state]) => {
        if (!state.occupied && state.inactivityDuration > 300000) {
          const roomDevices = devices?.filter(d => d.location === roomId && d.status === 'on') || [];
          
          if (roomDevices.length > 0) {
            proposals.push({
              type: 'room_optimization',
              roomId,
              priority: 'medium',
              inactivityMinutes: Math.floor(state.inactivityDuration / 60000),
              affectedDevices: roomDevices.map(d => ({
                id: d.id,
                name: d.name,
                type: d.type
              })),
              recommendations: [
                {
                  action: 'turn_off_unused',
                  description: `${roomId}已无人超过5分钟，建议关闭设备`,
                  estimatedSavings: roomDevices.reduce((sum, d) => sum + this.estimateCarbonSavings(d, 30).kgCO2, 0)
                }
              ]
            });
          }
        }
      });
    }

    const timeBasedProposal = this.generateTimeBasedProposal(timeOfDay, intensityLevel);
    if (timeBasedProposal) {
      proposals.push(timeBasedProposal);
    }

    if (intensityLevel === 'low' || intensityLevel === 'very_low') {
      proposals.push({
        type: 'opportunistic',
        priority: 'low',
        title: '低碳时段提示',
        description: '当前电网碳强度较低，是使用高能耗设备的好时机',
        recommendations: [
          {
            action: 'recommended_usage',
            description: '适合使用洗衣机、洗碗机、电热水器等设备',
            window: '现在开始'
          }
        ]
      });
    }

    const proposal = {
      id: `proposal_${Date.now()}`,
      timestamp: Date.now(),
      context: {
        carbonIntensity: carbonIntensity?.value,
        intensityLevel,
        timeOfDay,
        deviceCount: devices?.length || 0
      },
      proposals: proposals.sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      }),
      summary: this.generateSummary(proposals, intensityLevel)
    };

    this.emit('proposal:generated', proposal);
    return proposal;
  }

  getIntensityLevel(value) {
    const levels = this.knowledgeBase.carbonIntensity;
    if (value <= levels.very_low.max) return 'very_low';
    if (value <= levels.low.max) return 'low';
    if (value <= levels.moderate.max) return 'moderate';
    if (value <= levels.high.max) return 'high';
    return 'very_high';
  }

  getDeviceTips(deviceType) {
    const deviceKnowledge = this.knowledgeBase.deviceTypes[deviceType];
    return deviceKnowledge?.ecoTips || [];
  }

  estimateCarbonSavings(device, minutes) {
    const powerKw = (device.powerRating || 0) / 1000;
    const hours = minutes / 60;
    const energyKwh = powerKw * hours;
    
    return {
      energy: energyKwh,
      kgCO2: energyKwh * 0.4,
      unit: 'kg CO2'
    };
  }

  generateTimeBasedProposal(timeOfDay, intensityLevel) {
    const now = new Date();
    const hour = now.getHours();

    if (hour >= 22 || hour < 6) {
      return {
        type: 'night_optimization',
        priority: 'medium',
        title: '夜间节能模式',
        description: '夜间时段，建议关闭非必要设备',
        recommendations: [
          {
            action: 'night_mode',
            description: '关闭所有非必要照明，降低空调温度设定',
            estimatedSavings: { kgCO2: 0.5 }
          },
          {
            action: 'schedule_high_load',
            description: '夜间是电网低谷时段，适合安排高能耗设备运行',
            recommendedTime: '02:00-06:00'
          }
        ]
      };
    }

    if (hour >= 7 && hour < 11) {
      return {
        type: 'morning_routine',
        priority: intensityLevel === 'high' ? 'high' : 'low',
        title: '早高峰时段',
        description: intensityLevel === 'high' ? '早高峰碳强度较高，建议节能' : '早高峰正常使用',
        recommendations: [
          {
            action: intensityLevel === 'high' ? 'reduce_usage' : 'normal_usage',
            description: intensityLevel === 'high' ? '建议减少非必要用电' : '适合正常使用',
            estimatedSavings: intensityLevel === 'high' ? { kgCO2: 0.3 } : { kgCO2: 0 }
          }
        ]
      };
    }

    return null;
  }

  generateSummary(proposals, intensityLevel) {
    const highPriority = proposals.filter(p => p.priority === 'high').length;
    const mediumPriority = proposals.filter(p => p.priority === 'medium').length;
    
    let actionLevel = '正常';
    if (intensityLevel === 'very_high') actionLevel = '紧急';
    else if (intensityLevel === 'high') actionLevel = '建议';
    else if (intensityLevel === 'moderate') actionLevel = '关注';

    return {
      actionLevel,
      intensityLevel,
      highPriorityCount: highPriority,
      mediumPriorityCount: mediumPriority,
      totalRecommendations: proposals.length,
      message: this.generateSummaryMessage(highPriority, mediumPriority, intensityLevel)
    };
  }

  generateSummaryMessage(highPriority, mediumPriority, intensityLevel) {
    const levelMessages = {
      very_low: '当前电网碳强度非常低，是使用高能耗设备的最佳时机。',
      low: '当前电网碳强度较低，可正常使用家电设备。',
      moderate: '当前电网碳强度中等，建议适度节能。',
      high: `当前电网碳强度较高，有${highPriority}项高优先级优化建议。`,
      very_high: `当前电网碳强度非常高！有${highPriority}项紧急优化建议，请立即采取行动。`
    };

    return levelMessages[intensityLevel] || '碳强度数据更新中...';
  }

  async inferNaturalLanguageCommand(command, context = {}) {
    if (!this.modelReady) {
      throw new Error('Model not ready');
    }

    this.inferenceCount++;

    if (this.cloudModelEndpoint) {
      try {
        return await this.callCloudModel(command, context);
      } catch (error) {
        console.log('Falling back to local inference:', error.message);
      }
    }

    return this.localInference(command, context);
  }

  localInference(command, context) {
    const commandLower = command.toLowerCase();
    const result = {
      originalCommand: command,
      intent: null,
      entities: [],
      actions: [],
      confidence: 0.5,
      interpretation: null
    };

    const intentPatterns = [
      {
        keywords: ['打开', '开启', 'turn on', '开'],
        intent: 'TURN_ON',
        handler: (cmd) => this.extractDeviceAndRoom(cmd, 'TURN_ON')
      },
      {
        keywords: ['关闭', '关掉', 'turn off', '关'],
        intent: 'TURN_OFF',
        handler: (cmd) => this.extractDeviceAndRoom(cmd, 'TURN_OFF')
      },
      {
        keywords: ['调高', '提高', '增加', '调大'],
        intent: 'INCREASE',
        handler: (cmd) => this.extractAdjustment(cmd, 'INCREASE')
      },
      {
        keywords: ['调低', '降低', '减少', '调小'],
        intent: 'DECREASE',
        handler: (cmd) => this.extractAdjustment(cmd, 'DECREASE')
      },
      {
        keywords: ['设置', '设定', '调到', 'set'],
        intent: 'SET_VALUE',
        handler: (cmd) => this.extractSetValue(cmd)
      },
      {
        keywords: ['节能', '省电', 'eco', '低碳'],
        intent: 'ENABLE_ECO',
        handler: (cmd) => this.extractEcoMode(cmd)
      },
      {
        keywords: ['回家模式', '到家', 'i am home'],
        intent: 'SCENE_HOME',
        handler: () => ({ scene: 'home', actions: ['activate_home_scene'] })
      },
      {
        keywords: ['离家模式', '出门', 'leaving'],
        intent: 'SCENE_AWAY',
        handler: () => ({ scene: 'away', actions: ['activate_away_scene'] })
      },
      {
        keywords: ['睡眠模式', '睡觉', 'sleep'],
        intent: 'SCENE_SLEEP',
        handler: () => ({ scene: 'sleep', actions: ['activate_sleep_scene'] })
      },
      {
        keywords: ['报告', '统计', '查看', 'show'],
        intent: 'QUERY',
        handler: (cmd) => this.extractQuery(cmd)
      }
    ];

    for (const pattern of intentPatterns) {
      for (const keyword of pattern.keywords) {
        if (commandLower.includes(keyword)) {
          result.intent = pattern.intent;
          const extracted = pattern.handler(commandLower);
          result.entities = extracted.entities || [];
          result.actions = extracted.actions || [extracted];
          result.confidence = 0.7;
          result.interpretation = this.generateInterpretation(result);
          break;
        }
      }
      if (result.intent) break;
    }

    if (!result.intent) {
      result.intent = 'UNKNOWN';
      result.interpretation = '无法理解您的指令，请尝试重新表述';
      result.confidence = 0.2;
    }

    this.emit('nlp:parsed', result);
    return result;
  }

  extractDeviceAndRoom(cmd, intent) {
    const devices = ['灯', '空调', '电视', '热水器', '洗衣机', '冰箱', '加湿器', '净化器', 'light', 'ac', 'air conditioner'];
    const rooms = ['客厅', '卧室', '厨房', '卫生间', '书房', '餐厅', 'living room', 'bedroom', 'kitchen'];

    const entities = [];

    for (const device of devices) {
      if (cmd.includes(device)) {
        entities.push({ type: 'device', value: device });
      }
    }

    for (const room of rooms) {
      if (cmd.includes(room)) {
        entities.push({ type: 'room', value: room });
      }
    }

    return {
      entities,
      actions: [{
        action: intent,
        target: entities.find(e => e.type === 'device')?.value,
        location: entities.find(e => e.type === 'room')?.value
      }]
    };
  }

  extractAdjustment(cmd, intent) {
    const entities = [];
    const targetDevices = ['温度', '亮度', '风速', '音量', 'temperature', 'brightness'];
    
    for (const target of targetDevices) {
      if (cmd.includes(target)) {
        entities.push({ type: 'parameter', value: target });
      }
    }

    const valueMatch = cmd.match(/(\d+)\s*(度|%|级)?/);
    if (valueMatch) {
      entities.push({ type: 'value', value: parseInt(valueMatch[1]) });
    }

    return {
      entities,
      actions: [{
        action: intent,
        parameter: entities.find(e => e.type === 'parameter')?.value,
        value: entities.find(e => e.type === 'value')?.value
      }]
    };
  }

  extractSetValue(cmd) {
    const entities = [];
    const targetDevices = ['温度', '亮度', '模式', 'temperature', 'brightness', 'mode'];
    
    for (const target of targetDevices) {
      if (cmd.includes(target)) {
        entities.push({ type: 'parameter', value: target });
      }
    }

    const valueMatch = cmd.match(/(\d+)\s*(度|%|级)?/);
    if (valueMatch) {
      entities.push({ type: 'value', value: parseInt(valueMatch[1]) });
    }

    const modes = ['制冷', '制热', '除湿', '送风', 'eco', '节能', '自动'];
    for (const mode of modes) {
      if (cmd.includes(mode)) {
        entities.push({ type: 'mode', value: mode });
      }
    }

    return {
      entities,
      actions: [{
        action: 'SET_VALUE',
        parameter: entities.find(e => e.type === 'parameter')?.value,
        value: entities.find(e => e.type === 'value')?.value,
        mode: entities.find(e => e.type === 'mode')?.value
      }]
    };
  }

  extractEcoMode(cmd) {
    const entities = [];
    const modes = ['开启', '打开', '关闭', 'enable', 'disable'];
    
    for (const mode of modes) {
      if (cmd.includes(mode)) {
        entities.push({ type: 'mode', value: mode });
      }
    }

    return {
      entities,
      actions: [{
        action: 'ENABLE_ECO',
        mode: entities.find(e => e.type === 'mode')?.value || 'enable'
      }]
    };
  }

  extractQuery(cmd) {
    const entities = [];
    const queryTypes = ['碳足迹', '能耗', '电量', '统计', '报告', 'carbon', 'energy', 'power'];
    
    for (const type of queryTypes) {
      if (cmd.includes(type)) {
        entities.push({ type: 'query_type', value: type });
      }
    }

    const timePeriods = ['今天', '本周', '本月', '昨天', '上周', 'today', 'week', 'month'];
    for (const period of timePeriods) {
      if (cmd.includes(period)) {
        entities.push({ type: 'time_period', value: period });
      }
    }

    return {
      entities,
      actions: [{
        action: 'QUERY',
        queryType: entities.find(e => e.type === 'query_type')?.value,
        timePeriod: entities.find(e => e.type === 'time_period')?.value || 'today'
      }]
    };
  }

  generateInterpretation(result) {
    const interpretations = {
      TURN_ON: `正在打开${result.entities.find(e => e.type === 'device')?.value || '设备'}`,
      TURN_OFF: `正在关闭${result.entities.find(e => e.type === 'device')?.value || '设备'}`,
      INCREASE: `正在调高${result.entities.find(e => e.type === 'parameter')?.value || '参数'}`,
      DECREASE: `正在调低${result.entities.find(e => e.type === 'parameter')?.value || '参数'}`,
      SET_VALUE: `正在设置${result.entities.find(e => e.type === 'parameter')?.value || '参数'}`,
      ENABLE_ECO: `正在切换节能模式`,
      SCENE_HOME: '正在激活回家模式',
      SCENE_AWAY: '正在激活离家模式',
      SCENE_SLEEP: '正在激活睡眠模式',
      QUERY: '正在查询相关数据'
    };

    return interpretations[result.intent] || '正在处理您的指令';
  }

  async callCloudModel(command, context) {
    if (!this.cloudModelEndpoint) {
      throw new Error('No cloud endpoint configured');
    }

    const response = await axios.post(this.cloudModelEndpoint, {
      command,
      context,
      model: 'lightweight-edge'
    });

    return response.data;
  }

  generatePersonalizedAdvice(userProfile, context) {
    if (!this.modelReady) {
      throw new Error('Model not ready');
    }

    this.inferenceCount++;

    const { usagePatterns, preferences, carbonHistory } = userProfile;
    const { carbonIntensity, forecast } = context;

    const advice = {
      id: `advice_${Date.now()}`,
      timestamp: Date.now(),
      context: {
        currentCarbon: carbonIntensity?.value,
        intensityLevel: this.getIntensityLevel(carbonIntensity?.value || 300)
      },
      recommendations: []
    };

    const preferredTime = usagePatterns?.preferredTime;
    const intensityLevel = this.getIntensityLevel(carbonIntensity?.value || 300);

    if (preferredTime && (intensityLevel === 'high' || intensityLevel === 'very_high')) {
      advice.recommendations.push({
        type: 'time_shift',
        title: '用电时间优化建议',
        description: `您通常在${this.getTimeDescription(preferredTime)}使用高能耗设备，建议调整到低碳时段`,
        priority: 'high',
        estimatedSavings: { kgCO2: 1.2, percentage: 35 },
        alternativeTime: forecast ? this.findBestLowCarbonWindow(forecast) : '02:00-06:00'
      });
    }

    if (preferences?.preferredTemperature) {
      const currentTemp = preferences.preferredTemperature;
      const ecoTemp = this.knowledgeBase.deviceTypes.air_conditioner.optimalTemp.sleep;
      
      if (currentTemp < ecoTemp - 2) {
        advice.recommendations.push({
          type: 'temperature_adjustment',
          title: '空调温度优化建议',
          description: `建议将空调温度提高${Math.min(3, ecoTemp - currentTemp)}°C，可显著降低能耗`,
          priority: 'medium',
          currentSetting: currentTemp,
          recommendedSetting: ecoTemp,
          estimatedSavings: { kgCO2: 0.5, percentage: 15 }
        });
      }
    }

    if (carbonHistory && carbonHistory.length > 0) {
      const avgCarbon = carbonHistory.reduce((sum, c) => sum + c.value, 0) / carbonHistory.length;
      const recentTrend = this.analyzeTrend(carbonHistory);

      advice.recommendations.push({
        type: 'trend_analysis',
        title: '碳足迹趋势分析',
        description: recentTrend.isImproving 
          ? '恭喜！您的碳足迹正在改善' 
          : '您的碳足迹有上升趋势，建议采取更多节能措施',
        priority: recentTrend.isImproving ? 'low' : 'medium',
        averageCarbon: avgCarbon,
        trend: recentTrend.direction,
        improvementRate: recentTrend.rate
      });
    }

    const intensityInfo = this.knowledgeBase.carbonIntensity[intensityLevel];
    advice.recommendations.push({
      type: 'current_status',
      title: `当前碳强度：${intensityInfo.label}`,
      description: intensityInfo.action,
      priority: intensityLevel === 'very_high' || intensityLevel === 'high' ? 'high' : 'low'
    });

    advice.summary = {
      totalRecommendations: advice.recommendations.length,
      highPriority: advice.recommendations.filter(r => r.priority === 'high').length,
      totalEstimatedSavings: advice.recommendations.reduce((sum, r) => sum + (r.estimatedSavings?.kgCO2 || 0), 0)
    };

    this.emit('advice:generated', advice);
    return advice;
  }

  getTimeDescription(time) {
    const descriptions = {
      morning: '早晨',
      afternoon: '下午',
      evening: '晚上',
      night: '夜间'
    };
    return descriptions[time] || time;
  }

  findBestLowCarbonWindow(forecast) {
    if (!forecast || forecast.length === 0) return '02:00-06:00';
    
    let lowest = Infinity;
    let bestWindow = null;

    for (let i = 0; i <= forecast.length - 2; i++) {
      const window = forecast.slice(i, i + 2);
      const avg = window.reduce((sum, f) => sum + f.value, 0) / window.length;
      
      if (avg < lowest) {
        lowest = avg;
        bestWindow = window;
      }
    }

    if (bestWindow) {
      return `${bestWindow[0].from} - ${bestWindow[bestWindow.length - 1].to}`;
    }

    return '02:00-06:00';
  }

  analyzeTrend(history) {
    if (history.length < 2) {
      return { isImproving: true, direction: 'stable', rate: 0 };
    }

    const recent = history.slice(-7);
    const earlier = history.slice(-14, -7);

    if (earlier.length === 0) {
      return { isImproving: true, direction: 'insufficient_data', rate: 0 };
    }

    const recentAvg = recent.reduce((sum, d) => sum + d.value, 0) / recent.length;
    const earlierAvg = earlier.reduce((sum, d) => sum + d.value, 0) / earlier.length;

    const rate = ((earlierAvg - recentAvg) / earlierAvg) * 100;

    return {
      isImproving: rate > 0,
      direction: rate > 5 ? 'improving' : rate < -5 ? 'declining' : 'stable',
      rate: Math.abs(rate)
    };
  }

  getStatistics() {
    return {
      modelReady: this.modelReady,
      inferenceCount: this.inferenceCount,
      cacheSize: this.modelCache.size,
      knowledgeBaseSize: Object.keys(this.knowledgeBase.deviceTypes).length
    };
  }
}

module.exports = LightweightModel;
