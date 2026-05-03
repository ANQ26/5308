const EventEmitter = require('events');

class EntityExtractor extends EventEmitter {
  constructor(options = {}) {
    super();
    this.entityRules = this.buildEntityRules();
    this.numberPatterns = this.buildNumberPatterns();
    this.timePatterns = this.buildTimePatterns();
  }

  buildEntityRules() {
    return {
      device: {
        patterns: [
          { regex: /(灯|灯光|电灯|照明|light|lamp)/i, type: 'light', weight: 1.0 },
          { regex: /(空调|冷气|暖气|ac\b|air ?conditioner|aircon)/i, type: 'air_conditioner', weight: 1.0 },
          { regex: /(热水器|热水|热得快|water ?heater)/i, type: 'water_heater', weight: 1.0 },
          { regex: /(洗衣机|洗衣|washer|washing ?machine)/i, type: 'washing_machine', weight: 1.0 },
          { regex: /(冰箱|冰柜|冷藏|fridge|refrigerator)/i, type: 'refrigerator', weight: 1.0 },
          { regex: /(电视|电视机|tv\b|television)/i, type: 'tv', weight: 1.0 },
          { regex: /(音箱|音响|喇叭|speaker)/i, type: 'speaker', weight: 1.0 },
          { regex: /(加湿器|加湿|humidifier)/i, type: 'humidifier', weight: 1.0 },
          { regex: /(净化器|空气净化器|purifier|air ?purifier)/i, type: 'purifier', weight: 1.0 },
          { regex: /(窗帘|窗纱|curtain)/i, type: 'curtain', weight: 1.0 },
          { regex: /(百叶窗|百叶|blind)/i, type: 'blind', weight: 1.0 }
        ]
      },
      room: {
        patterns: [
          { regex: /(客厅|起居室|大厅|living ?room|living\b)/i, type: 'living_room', weight: 1.0 },
          { regex: /(卧室|房间|卧房|bedroom)/i, type: 'bedroom', weight: 1.0 },
          { regex: /(厨房|厨房间|kitchen)/i, type: 'kitchen', weight: 1.0 },
          { regex: /(卫生间|厕所|浴室|洗手间|bathroom|restroom)/i, type: 'bathroom', weight: 1.0 },
          { regex: /(书房|工作室|办公室|study\b|office\b)/i, type: 'study', weight: 1.0 },
          { regex: /(餐厅|饭厅|dining ?room|dining\b)/i, type: 'dining_room', weight: 1.0 },
          { regex: /(阳台|balcony)/i, type: 'balcony', weight: 1.0 }
        ]
      },
      parameter: {
        patterns: [
          { regex: /(温度|气温|temperature|temp\b)/i, type: 'temperature', weight: 1.0 },
          { regex: /(亮度|明暗|brightness)/i, type: 'brightness', weight: 1.0 },
          { regex: /(湿度|humidity)/i, type: 'humidity', weight: 1.0 },
          { regex: /(风速|风量|fan ?speed)/i, type: 'fan_speed', weight: 1.0 },
          { regex: /(音量|声音|volume)/i, type: 'volume', weight: 1.0 },
          { regex: /(色温|颜色温度|color ?temperature)/i, type: 'color_temp', weight: 1.0 }
        ]
      },
      mode: {
        patterns: [
          { regex: /(制冷|冷|cool|cooling)/i, type: 'cool', weight: 1.0 },
          { regex: /(制热|热|heat|heating)/i, type: 'heat', weight: 1.0 },
          { regex: /(除湿|干燥|dry|dehumidify)/i, type: 'dry', weight: 1.0 },
          { regex: /(送风|吹风|fan\b|fan ?only)/i, type: 'fan', weight: 1.0 },
          { regex: /(自动|auto\b|automatic)/i, type: 'auto', weight: 1.0 },
          { regex: /(节能|省电|eco\b|energy ?saving)/i, type: 'eco', weight: 1.0 },
          { regex: /(睡眠|sleep\b|sleeping)/i, type: 'sleep', weight: 1.0 },
          { regex: /(强劲|强力|turbo\b|powerful)/i, type: 'turbo', weight: 1.0 }
        ]
      },
      time_period: {
        patterns: [
          { regex: /(今天|今日|today)/i, type: 'today', weight: 1.0 },
          { regex: /(昨天|昨日|yesterday)/i, type: 'yesterday', weight: 1.0 },
          { regex: /(本周|这周|this ?week|week\b)/i, type: 'week', weight: 1.0 },
          { regex: /(上周|last ?week)/i, type: 'last_week', weight: 1.0 },
          { regex: /(本月|这个月|this ?month|month\b)/i, type: 'month', weight: 1.0 },
          { regex: /(上月|上个月|last ?month)/i, type: 'last_month', weight: 1.0 }
        ]
      },
      action: {
        patterns: [
          { regex: /(打开|开启|启动|开|turn ?on|activate)/i, type: 'turn_on', weight: 1.0 },
          { regex: /(关闭|关掉|停止|关|turn ?off|deactivate)/i, type: 'turn_off', weight: 1.0 },
          { regex: /(调高|提高|增加|调大|升高|turn ?up|increase)/i, type: 'increase', weight: 1.0 },
          { regex: /(调低|降低|减少|调小|turn ?down|decrease)/i, type: 'decrease', weight: 1.0 }
        ]
      }
    };
  }

  buildNumberPatterns() {
    return [
      { regex: /(\d+(?:\.\d+)?)\s*度/, unit: 'celsius', type: 'temperature' },
      { regex: /(\d+(?:\.\d+)?)\s*℃/, unit: 'celsius', type: 'temperature' },
      { regex: /(\d+(?:\.\d+)?)\s*°C/, unit: 'celsius', type: 'temperature' },
      { regex: /(\d+(?:\.\d+)?)\s*%/, unit: 'percent', type: 'percentage' },
      { regex: /(\d+(?:\.\d+)?)\s*小时/, unit: 'hour', type: 'duration' },
      { regex: /(\d+(?:\.\d+)?)\s*分钟/, unit: 'minute', type: 'duration' },
      { regex: /(\d+(?:\.\d+)?)\s*秒/, unit: 'second', type: 'duration' },
      { regex: /(\d+(?:\.\d+)?)\s*点/, unit: 'hour', type: 'time' },
      { regex: /(\d+(?:\.\d+)?)\s*:/, unit: 'hour', type: 'time' }
    ];
  }

  buildTimePatterns() {
    return {
      absolute: [
        { regex: /(\d{1,2}):(\d{2})(?::(\d{2}))?/, handler: this.parseTimeString },
        { regex: /(\d{1,2})点(?:(\d{1,2})分)?/, handler: this.parseChineseTime },
        { regex: /(早上|上午|早晨|凌晨)(\d{1,2})?点?/, handler: this.parsePeriodTime },
        { regex: /(下午|傍晚|晚上|夜间)(\d{1,2})?点?/, handler: this.parsePeriodTime }
      ],
      relative: [
        { regex: /(\d+)\s*分钟?后/, handler: (match) => ({ type: 'relative', value: parseInt(match[1]), unit: 'minute' }) },
        { regex: /(\d+)\s*小时?后/, handler: (match) => ({ type: 'relative', value: parseInt(match[1]), unit: 'hour' }) },
        { regex: /(\d+)\s*秒?后/, handler: (match) => ({ type: 'relative', value: parseInt(match[1]), unit: 'second' }) },
        { regex: /半小时后/, handler: () => ({ type: 'relative', value: 30, unit: 'minute' }) },
        { regex: /一个小时?后/, handler: () => ({ type: 'relative', value: 1, unit: 'hour' }) }
      ]
    };
  }

  async extract(command, context = {}) {
    const entities = [];
    const commandLower = command.toLowerCase();

    for (const [entityType, entityConfig] of Object.entries(this.entityRules)) {
      const extracted = this.extractByPatterns(commandLower, entityType, entityConfig.patterns);
      entities.push(...extracted);
    }

    const numberEntities = this.extractNumbers(command);
    entities.push(...numberEntities);

    const timeEntities = this.extractTime(command);
    entities.push(...timeEntities);

    const fuzzyEntities = this.extractFuzzyEntities(command, context);
    entities.push(...fuzzyEntities);

    const resolvedEntities = this.resolveAmbiguities(entities, context);

    this.emit('entities:extracted', { command, entities: resolvedEntities });
    return resolvedEntities;
  }

  extractByPatterns(command, entityType, patterns) {
    const entities = [];

    for (const pattern of patterns) {
      const match = command.match(pattern.regex);
      if (match) {
        entities.push({
          type: entityType,
          value: pattern.type,
          matchedText: match[0],
          weight: pattern.weight,
          position: match.index
        });
      }
    }

    return entities;
  }

  extractNumbers(command) {
    const entities = [];

    for (const pattern of this.numberPatterns) {
      const regex = new RegExp(pattern.regex.source, 'gi');
      let match;

      while ((match = regex.exec(command)) !== null) {
        entities.push({
          type: 'number',
          subtype: pattern.type,
          value: parseFloat(match[1]),
          unit: pattern.unit,
          matchedText: match[0],
          position: match.index,
          weight: 0.9
        });
      }
    }

    const simpleNumbers = command.match(/\d+(?:\.\d+)?/g);
    if (simpleNumbers) {
      for (const num of simpleNumbers) {
        const alreadyExtracted = entities.some(e => 
          e.matchedText && e.matchedText.includes(num)
        );
        
        if (!alreadyExtracted) {
          entities.push({
            type: 'number',
            subtype: 'generic',
            value: parseFloat(num),
            matchedText: num,
            position: command.indexOf(num),
            weight: 0.5
          });
        }
      }
    }

    return entities;
  }

  extractTime(command) {
    const entities = [];

    for (const pattern of this.timePatterns.absolute) {
      const match = command.match(pattern.regex);
      if (match) {
        const parsed = pattern.handler(match);
        entities.push({
          type: 'time',
          subtype: 'absolute',
          ...parsed,
          matchedText: match[0],
          position: match.index,
          weight: 1.0
        });
      }
    }

    for (const pattern of this.timePatterns.relative) {
      const match = command.match(pattern.regex);
      if (match) {
        const parsed = pattern.handler(match);
        entities.push({
          type: 'time',
          subtype: 'relative',
          ...parsed,
          matchedText: match[0],
          position: match.index,
          weight: 1.0
        });
      }
    }

    return entities;
  }

  parseTimeString(match) {
    const hour = parseInt(match[1]);
    const minute = parseInt(match[2]) || 0;
    const second = match[3] ? parseInt(match[3]) : 0;

    return {
      hour,
      minute,
      second,
      formatted: `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
    };
  }

  parseChineseTime(match) {
    const hour = parseInt(match[1]);
    const minute = match[2] ? parseInt(match[2]) : 0;

    return {
      hour,
      minute,
      second: 0,
      formatted: `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
    };
  }

  parsePeriodTime(match) {
    const period = match[1];
    const hour = match[2] ? parseInt(match[2]) : null;

    let periodType;
    let defaultHour;

    switch (period) {
      case '早上':
      case '上午':
      case '早晨':
        periodType = 'morning';
        defaultHour = 8;
        break;
      case '凌晨':
        periodType = 'early_morning';
        defaultHour = 5;
        break;
      case '下午':
      case '傍晚':
        periodType = 'afternoon';
        defaultHour = 14;
        break;
      case '晚上':
      case '夜间':
        periodType = 'evening';
        defaultHour = 20;
        break;
      default:
        periodType = 'unknown';
        defaultHour = 12;
    }

    const actualHour = hour !== null ? hour : defaultHour;

    return {
      period: periodType,
      hour: actualHour,
      minute: 0,
      second: 0,
      formatted: `${actualHour.toString().padStart(2, '0')}:00`
    };
  }

  extractFuzzyEntities(command, context) {
    const entities = [];
    const commandLower = command.toLowerCase();

    const contextReferences = {
      '它': { type: 'context_reference', value: 'last_device' },
      '这个': { type: 'context_reference', value: 'current_device' },
      '那个': { type: 'context_reference', value: 'previous_device' },
      '刚才': { type: 'context_reference', value: 'last_action' },
      '之前': { type: 'context_reference', value: 'previous_action' },
      'it': { type: 'context_reference', value: 'last_device' },
      'this': { type: 'context_reference', value: 'current_device' },
      'that': { type: 'context_reference', value: 'previous_device' }
    };

    for (const [ref, entity] of Object.entries(contextReferences)) {
      if (commandLower.includes(ref)) {
        entities.push({
          ...entity,
          matchedText: ref,
          weight: 0.8
        });
      }
    }

    const vagueReferences = {
      '所有': { type: 'vague_reference', value: 'all_devices', scope: 'global' },
      '全部': { type: 'vague_reference', value: 'all_devices', scope: 'global' },
      '每个': { type: 'vague_reference', value: 'each_device', scope: 'current_room' },
      '到处': { type: 'vague_reference', value: 'all_rooms', scope: 'global' },
      '楼上': { type: 'vague_reference', value: 'upstairs', scope: 'floor' },
      '楼下': { type: 'vague_reference', value: 'downstairs', scope: 'floor' }
    };

    for (const [ref, entity] of Object.entries(vagueReferences)) {
      if (commandLower.includes(ref)) {
        entities.push({
          ...entity,
          matchedText: ref,
          weight: 0.7
        });
      }
    }

    return entities;
  }

  resolveAmbiguities(entities, context) {
    const resolved = [...entities];
    const deviceEntities = entities.filter(e => e.type === 'device');
    const roomEntities = entities.filter(e => e.type === 'room');
    const numberEntities = entities.filter(e => e.type === 'number');
    const parameterEntities = entities.filter(e => e.type === 'parameter');

    if (deviceEntities.length > 0 && roomEntities.length > 0) {
      for (const device of deviceEntities) {
        for (const room of roomEntities) {
          if (Math.abs(device.position - room.position) < 20) {
            device.associatedRoom = room.value;
            room.associatedDevice = device.value;
          }
        }
      }
    }

    if (numberEntities.length > 0 && parameterEntities.length > 0) {
      for (const param of parameterEntities) {
        const closestNumber = this.findClosestEntity(param, numberEntities);
        if (closestNumber && Math.abs(param.position - closestNumber.position) < 30) {
          param.associatedValue = closestNumber.value;
          param.associatedUnit = closestNumber.unit;
          closestNumber.associatedParameter = param.value;
        }
      }
    }

    const contextReferences = entities.filter(e => e.type === 'context_reference');
    for (const ref of contextReferences) {
      if (ref.value === 'last_device' && context.lastDevice) {
        ref.resolvedValue = context.lastDevice;
        ref.resolvedType = 'device';
      } else if (ref.value === 'last_action' && context.lastAction) {
        ref.resolvedValue = context.lastAction;
        ref.resolvedType = 'action';
      }
    }

    return resolved;
  }

  findClosestEntity(target, entities) {
    if (entities.length === 0) return null;

    let closest = null;
    let minDistance = Infinity;

    for (const entity of entities) {
      const distance = Math.abs(target.position - entity.position);
      if (distance < minDistance) {
        minDistance = distance;
        closest = entity;
      }
    }

    return closest;
  }

  groupByType(entities) {
    const grouped = {};

    for (const entity of entities) {
      if (!grouped[entity.type]) {
        grouped[entity.type] = [];
      }
      grouped[entity.type].push(entity);
    }

    return grouped;
  }

  getPrimaryEntity(entities, type) {
    const typeEntities = entities.filter(e => e.type === type);
    if (typeEntities.length === 0) return null;

    typeEntities.sort((a, b) => b.weight - a.weight);
    return typeEntities[0];
  }

  validateEntities(entities, requiredTypes) {
    const missing = [];
    const found = {};

    for (const type of requiredTypes) {
      const typeEntities = entities.filter(e => e.type === type);
      if (typeEntities.length === 0) {
        missing.push(type);
      } else {
        found[type] = typeEntities;
      }
    }

    return {
      valid: missing.length === 0,
      missing,
      found
    };
  }
}

module.exports = EntityExtractor;
