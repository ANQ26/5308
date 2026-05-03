const EventEmitter = require('events');

class GlobalOptimizer extends EventEmitter {
  constructor(carbonIntensityService, behaviorAnalyzer) {
    super();
    this.carbonService = carbonIntensityService;
    this.behaviorAnalyzer = behaviorAnalyzer;
    this.optimizationStrategies = [];
    this.activeOptimizations = [];
    this.scheduledTasks = [];
  }

  registerStrategy(strategy) {
    this.optimizationStrategies.push({
      id: `strategy_${Date.now()}`,
      ...strategy,
      enabled: true,
      lastApplied: null,
      applicationCount: 0
    });
  }

  initializeDefaultStrategies() {
    this.registerStrategy({
      name: 'Low Carbon Window Shifting',
      description: '将高能耗设备调度到碳强度较低的时段',
      type: 'time_shifting',
      priority: 1,
      applicableDevices: ['washing_machine', 'water_heater', 'dishwasher'],
      evaluate: (context) => this.evaluateTimeShifting(context),
      execute: (context) => this.executeTimeShifting(context)
    });

    this.registerStrategy({
      name: 'Adaptive Temperature Setpoint',
      description: '根据室外温度和碳强度动态调整空调温度设定',
      type: 'temperature_adjustment',
      priority: 2,
      applicableDevices: ['air_conditioner'],
      evaluate: (context) => this.evaluateTemperatureAdjustment(context),
      execute: (context) => this.executeTemperatureAdjustment(context)
    });

    this.registerStrategy({
      name: 'Unoccupied Room Optimization',
      description: '无人房间自动关闭或降低设备功率',
      type: 'occupancy_based',
      priority: 1,
      applicableDevices: ['light', 'air_conditioner'],
      evaluate: (context) => this.evaluateOccupancyBased(context),
      execute: (context) => this.executeOccupancyBased(context)
    });

    this.registerStrategy({
      name: 'Peak Demand Reduction',
      description: '电网高峰时段降低整体负荷',
      type: 'demand_response',
      priority: 3,
      applicableDevices: ['*'],
      evaluate: (context) => this.evaluateDemandResponse(context),
      execute: (context) => this.executeDemandResponse(context)
    });

    console.log('Initialized 4 default optimization strategies');
  }

  evaluateTimeShifting(context) {
    const { device, carbonForecast, userPreferences } = context;
    
    if (!device || !carbonForecast) return { applicable: false };

    const currentIntensity = this.carbonService.currentIntensity?.value || 400;
    const lowCarbonWindow = this.carbonService.getLowCarbonWindow(60);

    if (!lowCarbonWindow) return { applicable: false };

    const savings = this.carbonService.getCarbonSavings(
      device.powerConsumption / 1000,
      currentIntensity,
      lowCarbonWindow.averageIntensity
    );

    const applicable = savings.savingsPercentage > 15;

    return {
      applicable,
      savings,
      recommendedWindow: lowCarbonWindow,
      currentIntensity,
      targetIntensity: lowCarbonWindow.averageIntensity
    };
  }

  executeTimeShifting(context) {
    const { device, evaluation } = context;
    
    const optimization = {
      id: `opt_${Date.now()}`,
      strategy: 'time_shifting',
      deviceId: device.id,
      deviceName: device.name,
      recommendedWindow: evaluation.recommendedWindow,
      savings: evaluation.savings,
      status: 'pending',
      createdAt: Date.now()
    };

    this.activeOptimizations.push(optimization);
    this.emit('optimization:proposed', optimization);

    return optimization;
  }

  evaluateTemperatureAdjustment(context) {
    const { device, carbonIntensity, outdoorTemp, roomOccupancy } = context;
    
    if (!device || device.type !== 'air_conditioner') {
      return { applicable: false };
    }

    const intensityLevel = this.carbonService.getIntensityLevel(carbonIntensity);
    const currentTemp = device.currentTemp || 24;
    const userPreferred = this.behaviorAnalyzer.userPreferences.preferredTemperature;

    let adjustments = [];
    
    if (intensityLevel === 'very_high' || intensityLevel === 'high') {
      if (currentTemp < userPreferred + 2) {
        adjustments.push({
          type: 'temperature_increase',
          from: currentTemp,
          to: userPreferred + 2,
          reason: '高碳强度时段，提高设定温度以节能'
        });
      }
    }

    if (!roomOccupancy) {
      adjustments.push({
        type: 'eco_mode',
        reason: '房间无人，切换到节能模式'
      });
    }

    return {
      applicable: adjustments.length > 0,
      adjustments,
      intensityLevel,
      currentTemp,
      userPreferred
    };
  }

  executeTemperatureAdjustment(context) {
    const { device, evaluation } = context;
    
    const optimization = {
      id: `opt_${Date.now()}`,
      strategy: 'temperature_adjustment',
      deviceId: device.id,
      deviceName: device.name,
      adjustments: evaluation.adjustments,
      intensityLevel: evaluation.intensityLevel,
      status: 'pending',
      createdAt: Date.now()
    };

    this.activeOptimizations.push(optimization);
    this.emit('optimization:proposed', optimization);

    return optimization;
  }

  evaluateOccupancyBased(context) {
    const { device, roomOccupancy, inactivityDuration } = context;
    
    if (!device) return { applicable: false };

    const applicableDeviceTypes = ['light', 'air_conditioner'];
    if (!applicableDeviceTypes.includes(device.type)) {
      return { applicable: false };
    }

    if (!roomOccupancy && inactivityDuration > 300000) {
      return {
        applicable: true,
        action: device.type === 'light' ? 'turn_off' : 'set_eco_mode',
        reason: '房间无人超过5分钟',
        inactivityDuration
      };
    }

    return { applicable: false };
  }

  executeOccupancyBased(context) {
    const { device, evaluation } = context;
    
    const optimization = {
      id: `opt_${Date.now()}`,
      strategy: 'occupancy_based',
      deviceId: device.id,
      deviceName: device.name,
      action: evaluation.action,
      reason: evaluation.reason,
      inactivityDuration: evaluation.inactivityDuration,
      status: 'pending',
      createdAt: Date.now()
    };

    this.activeOptimizations.push(optimization);
    this.emit('optimization:proposed', optimization);

    return optimization;
  }

  evaluateDemandResponse(context) {
    const { carbonIntensity, totalPower, devices } = context;
    
    const intensityLevel = this.carbonService.getIntensityLevel(carbonIntensity);
    
    if (intensityLevel !== 'very_high' && intensityLevel !== 'high') {
      return { applicable: false };
    }

    const reductionTargets = [];
    const prioritizedDevices = this.prioritizeDevicesForReduction(devices);

    const targetReduction = intensityLevel === 'very_high' ? 0.3 : 0.15;
    const targetPower = totalPower * (1 - targetReduction);

    let currentReduction = 0;
    for (const device of prioritizedDevices) {
      if (currentReduction >= targetPower) break;
      
      if (device.powerConsumption > 0) {
        reductionTargets.push({
          deviceId: device.id,
          deviceName: device.name,
          deviceType: device.type,
          currentPower: device.powerConsumption,
          recommendedAction: device.type === 'water_heater' ? 'reduce_power' : 'turn_off',
          priority: device.optimizationPriority
        });
        currentReduction += device.powerConsumption;
      }
    }

    return {
      applicable: reductionTargets.length > 0,
      intensityLevel,
      currentPower: totalPower,
      targetReduction,
      targetPower,
      reductionTargets
    };
  }

  executeDemandResponse(context) {
    const { evaluation } = context;
    
    const optimization = {
      id: `opt_${Date.now()}`,
      strategy: 'demand_response',
      intensityLevel: evaluation.intensityLevel,
      currentPower: evaluation.currentPower,
      targetPower: evaluation.targetPower,
      reductionTargets: evaluation.reductionTargets,
      status: 'pending',
      createdAt: Date.now()
    };

    this.activeOptimizations.push(optimization);
    this.emit('optimization:proposed', optimization);

    return optimization;
  }

  prioritizeDevicesForReduction(devices) {
    const priorityOrder = {
      'water_heater': 1,
      'washing_machine': 2,
      'air_conditioner': 3,
      'light': 4
    };

    return devices
      .filter(d => d.status === 'on' && d.powerConsumption > 0)
      .map(d => ({
        ...d,
        optimizationPriority: priorityOrder[d.type] || 10
      }))
      .sort((a, b) => a.optimizationPriority - b.optimizationPriority);
  }

  runGlobalOptimization(context) {
    const { devices, carbonIntensity, roomStates } = context;
    
    const recommendations = [];

    this.optimizationStrategies
      .filter(s => s.enabled)
      .sort((a, b) => a.priority - b.priority)
      .forEach(strategy => {
        devices.forEach(device => {
          if (strategy.applicableDevices.includes('*') || 
              strategy.applicableDevices.includes(device.type)) {
            
            const roomState = roomStates?.[device.location];
            
            const evaluationContext = {
              device,
              carbonIntensity,
              carbonForecast: this.carbonService.forecastData,
              roomOccupancy: roomState?.occupied,
              inactivityDuration: roomState?.inactivityDuration || 0,
              outdoorTemp: context.outdoorTemp,
              totalPower: context.totalPower,
              devices,
              userPreferences: this.behaviorAnalyzer.getUserPreferences()
            };

            const evaluation = strategy.evaluate(evaluationContext);
            
            if (evaluation.applicable) {
              const optimization = strategy.execute({
                device,
                evaluation,
                context: evaluationContext
              });
              
              recommendations.push({
                ...optimization,
                strategyName: strategy.name,
                strategyType: strategy.type
              });
            }
          }
        });
      });

    this.emit('optimization:run', {
      timestamp: Date.now(),
      recommendations,
      context: { carbonIntensity, deviceCount: devices.length }
    });

    return recommendations;
  }

  acceptOptimization(optimizationId) {
    const optimization = this.activeOptimizations.find(o => o.id === optimizationId);
    if (optimization) {
      optimization.status = 'accepted';
      optimization.acceptedAt = Date.now();
      this.emit('optimization:accepted', optimization);
      return optimization;
    }
    return null;
  }

  rejectOptimization(optimizationId) {
    const optimization = this.activeOptimizations.find(o => o.id === optimizationId);
    if (optimization) {
      optimization.status = 'rejected';
      optimization.rejectedAt = Date.now();
      this.emit('optimization:rejected', optimization);
      return optimization;
    }
    return null;
  }

  getOptimizationHistory(status = null) {
    if (status) {
      return this.activeOptimizations.filter(o => o.status === status);
    }
    return [...this.activeOptimizations];
  }

  getCarbonSavingsSummary() {
    const acceptedOptimizations = this.activeOptimizations.filter(o => o.status === 'accepted');
    
    let totalSavingsKg = 0;
    let totalSavingsPercentage = 0;
    let count = 0;

    acceptedOptimizations.forEach(opt => {
      if (opt.savings) {
        totalSavingsKg += opt.savings.savingsKg;
        totalSavingsPercentage += opt.savings.savingsPercentage;
        count++;
      }
    });

    return {
      totalSavingsKg,
      averageSavingsPercentage: count > 0 ? totalSavingsPercentage / count : 0,
      optimizationsApplied: count,
      period: 'since_last_reset'
    };
  }

  scheduleOptimizationTask(task) {
    const scheduledTask = {
      id: `task_${Date.now()}`,
      ...task,
      status: 'scheduled',
      createdAt: Date.now()
    };
    
    this.scheduledTasks.push(scheduledTask);
    this.emit('task:scheduled', scheduledTask);
    
    return scheduledTask;
  }

  getScheduledTasks() {
    return [...this.scheduledTasks];
  }
}

module.exports = GlobalOptimizer;
