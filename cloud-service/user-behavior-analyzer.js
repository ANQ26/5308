const EventEmitter = require('events');

class UserBehaviorAnalyzer extends EventEmitter {
  constructor() {
    super();
    this.behaviorPatterns = new Map();
    this.usageHistory = [];
    this.userPreferences = {
      preferredTemperature: 24,
      preferredHumidity: 50,
      ecoModePreference: 'auto',
      typicalWakeUpTime: '07:00',
      typicalSleepTime: '23:00',
      presencePatterns: {}
    };
  }

  recordDeviceUsage(deviceId, action, context = {}) {
    const usageRecord = {
      timestamp: Date.now(),
      deviceId,
      action,
      context: {
        room: context.room,
        timeOfDay: this.getTimeOfDay(),
        dayOfWeek: this.getDayOfWeek(),
        temperature: context.temperature,
        occupancy: context.occupancy,
        ...context
      }
    };

    this.usageHistory.push(usageRecord);

    if (this.usageHistory.length > 10000) {
      this.usageHistory = this.usageHistory.slice(-5000);
    }

    this.updateBehaviorPatterns(deviceId, action, context);
    this.emit('usage:recorded', usageRecord);

    return usageRecord;
  }

  getTimeOfDay() {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 18) return 'afternoon';
    if (hour >= 18 && hour < 22) return 'evening';
    return 'night';
  }

  getDayOfWeek() {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    return days[new Date().getDay()];
  }

  updateBehaviorPatterns(deviceId, action, context) {
    const key = `${deviceId}:${action}`;
    
    if (!this.behaviorPatterns.has(key)) {
      this.behaviorPatterns.set(key, {
        deviceId,
        action,
        totalCount: 0,
        timeDistribution: {
          morning: 0,
          afternoon: 0,
          evening: 0,
          night: 0
        },
        dayDistribution: {},
        contextCorrelations: [],
        lastOccurrence: null
      });
    }

    const pattern = this.behaviorPatterns.get(key);
    const timeOfDay = this.getTimeOfDay();
    const dayOfWeek = this.getDayOfWeek();

    pattern.totalCount++;
    pattern.timeDistribution[timeOfDay]++;
    pattern.dayDistribution[dayOfWeek] = (pattern.dayDistribution[dayOfWeek] || 0) + 1;
    pattern.lastOccurrence = Date.now();

    if (context.temperature !== undefined) {
      pattern.contextCorrelations.push({
        temperature: context.temperature,
        occupancy: context.occupancy,
        timestamp: Date.now()
      });
    }

    this.behaviorPatterns.set(key, pattern);
  }

  analyzeUsagePatterns(deviceId = null) {
    const patterns = deviceId 
      ? Array.from(this.behaviorPatterns.entries()).filter(([k]) => k.startsWith(deviceId))
      : Array.from(this.behaviorPatterns.entries());

    return patterns.map(([key, pattern]) => ({
      key,
      ...pattern,
      analysis: {
        preferredTime: this.getPreferredTime(pattern.timeDistribution),
        preferredDays: this.getPreferredDays(pattern.dayDistribution),
        usageFrequency: pattern.totalCount / Math.max(1, (pattern.lastOccurrence - this.getFirstOccurrence(pattern)) / (1000 * 60 * 60 * 24))
      }
    }));
  }

  getFirstOccurrence(pattern) {
    if (pattern.contextCorrelations && pattern.contextCorrelations.length > 0) {
      return pattern.contextCorrelations[0].timestamp;
    }
    return pattern.lastOccurrence;
  }

  getPreferredTime(timeDistribution) {
    const times = Object.entries(timeDistribution);
    if (times.length === 0) return null;
    
    times.sort((a, b) => b[1] - a[1]);
    return {
      time: times[0][0],
      confidence: times[0][1] / Math.max(1, Object.values(timeDistribution).reduce((a, b) => a + b, 0))
    };
  }

  getPreferredDays(dayDistribution) {
    const days = Object.entries(dayDistribution);
    if (days.length === 0) return [];

    days.sort((a, b) => b[1] - a[1]);
    const total = days.reduce((sum, [_, count]) => sum + count, 0);

    return days.slice(0, 3).map(([day, count]) => ({
      day,
      confidence: count / Math.max(1, total)
    }));
  }

  predictNextUsage(deviceId, action) {
    const key = `${deviceId}:${action}`;
    const pattern = this.behaviorPatterns.get(key);

    if (!pattern || pattern.totalCount < 5) {
      return null;
    }

    const preferredTime = this.getPreferredTime(pattern.timeDistribution);
    const timeToNextUsage = this.estimateTimeToNextUsage(preferredTime);

    return {
      deviceId,
      action,
      predictedTime: timeToNextUsage,
      confidence: preferredTime.confidence,
      preferredTime: preferredTime.time
    };
  }

  estimateTimeToNextUsage(preferredTime) {
    const now = new Date();
    const currentHour = now.getHours();
    
    let targetHour;
    switch (preferredTime.time) {
      case 'morning':
        targetHour = 8;
        break;
      case 'afternoon':
        targetHour = 14;
        break;
      case 'evening':
        targetHour = 20;
        break;
      case 'night':
      default:
        targetHour = 23;
        break;
    }

    let hoursToTarget = targetHour - currentHour;
    if (hoursToTarget < 0) hoursToTarget += 24;

    return {
      hours: hoursToTarget,
      minutes: hoursToTarget * 60,
      timestamp: new Date(now.getTime() + hoursToTarget * 60 * 60 * 1000)
    };
  }

  generatePersonalizedSuggestions() {
    const suggestions = [];
    const patterns = this.analyzeUsagePatterns();

    const acPatterns = patterns.filter(p => p.key.includes('air_conditioner'));
    const lightPatterns = patterns.filter(p => p.key.includes('light'));

    for (const pattern of acPatterns) {
      if (pattern.analysis.preferredTime) {
        suggestions.push({
          type: 'temperature_schedule',
          title: '智能温度调节建议',
          description: `根据您的使用习惯，建议在${this.getTimeDescription(pattern.analysis.preferredTime.time)}提前调节空调温度`,
          confidence: pattern.analysis.preferredTime.confidence,
          action: {
            type: 'schedule',
            deviceId: pattern.deviceId,
            time: pattern.analysis.preferredTime.time,
            parameters: { temperature: this.userPreferences.preferredTemperature }
          }
        });
      }
    }

    for (const pattern of lightPatterns) {
      if (pattern.analysis.preferredDays && pattern.analysis.preferredDays.length > 0) {
        const preferredDays = pattern.analysis.preferredDays.map(d => this.getDayNameCN(d.day)).join('、');
        suggestions.push({
          type: 'light_schedule',
          title: '照明自动化建议',
          description: `您通常在${preferredDays}的${this.getTimeDescription(pattern.analysis.preferredTime.time)}使用灯光，建议设置自动化场景`,
          confidence: pattern.analysis.preferredTime?.confidence || 0.5,
          action: {
            type: 'automation',
            deviceId: pattern.deviceId,
            trigger: {
              time: pattern.analysis.preferredTime.time,
              days: pattern.analysis.preferredDays.map(d => d.day)
            }
          }
        });
      }
    }

    suggestions.push({
      type: 'carbon_optimization',
      title: '低碳使用建议',
      description: '建议在电网碳强度较低时段（通常为凌晨2:00-6:00）使用高能耗设备（如洗衣机、电热水器）',
      confidence: 0.85,
      action: {
        type: 'delay_usage',
        devices: ['washing_machine', 'water_heater'],
        recommendedTime: '02:00-06:00'
      }
    });

    return suggestions.sort((a, b) => b.confidence - a.confidence);
  }

  getTimeDescription(time) {
    const descriptions = {
      morning: '早晨（6:00-12:00）',
      afternoon: '下午（12:00-18:00）',
      evening: '晚上（18:00-22:00）',
      night: '夜间（22:00-6:00）'
    };
    return descriptions[time] || time;
  }

  getDayNameCN(day) {
    const dayNames = {
      sunday: '周日',
      monday: '周一',
      tuesday: '周二',
      wednesday: '周三',
      thursday: '周四',
      friday: '周五',
      saturday: '周六'
    };
    return dayNames[day] || day;
  }

  updateUserPreferences(preferences) {
    this.userPreferences = {
      ...this.userPreferences,
      ...preferences
    };
    this.emit('preferences:updated', this.userPreferences);
    return this.userPreferences;
  }

  getUserPreferences() {
    return { ...this.userPreferences };
  }

  getUsageStatistics(days = 7) {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const recentHistory = this.usageHistory.filter(r => r.timestamp > cutoff);

    const deviceStats = new Map();
    const hourlyStats = new Array(24).fill(0);

    recentHistory.forEach(record => {
      if (!deviceStats.has(record.deviceId)) {
        deviceStats.set(record.deviceId, { count: 0, actions: new Set() });
      }
      const stats = deviceStats.get(record.deviceId);
      stats.count++;
      stats.actions.add(record.action);

      const hour = new Date(record.timestamp).getHours();
      hourlyStats[hour]++;
    });

    const peakHours = this.findPeakHours(hourlyStats);

    return {
      period: `${days} days`,
      totalActions: recentHistory.length,
      deviceBreakdown: Array.from(deviceStats.entries()).map(([id, stats]) => ({
        deviceId: id,
        count: stats.count,
        actions: Array.from(stats.actions)
      })),
      hourlyDistribution: hourlyStats,
      peakHours,
      mostActiveTime: this.getTimeOfDayForHour(peakHours[0])
    };
  }

  findPeakHours(hourlyStats) {
    const hours = hourlyStats.map((count, hour) => ({ hour, count }));
    hours.sort((a, b) => b.count - a.count);
    return hours.slice(0, 3).map(h => h.hour);
  }

  getTimeOfDayForHour(hour) {
    if (hour >= 6 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 18) return 'afternoon';
    if (hour >= 18 && hour < 22) return 'evening';
    return 'night';
  }
}

module.exports = UserBehaviorAnalyzer;
