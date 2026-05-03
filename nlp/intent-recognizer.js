const EventEmitter = require('events');

class IntentRecognizer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.patterns = this.buildPatterns();
    this.synonyms = this.buildSynonyms();
    this.confidenceThreshold = options.confidenceThreshold || 0.5;
    this.useFuzzyMatching = options.useFuzzyMatching !== false;
  }

  buildPatterns() {
    return {
      device_control: {
        intents: [
          {
            name: 'TURN_ON',
            patterns: [
              { regex: /(打开|开启|启动|开|turn on|activate)/i, weight: 1.0 },
              { regex: /(打开.*灯|开灯)/i, weight: 0.9 },
              { regex: /(开启.*空调|开空调)/i, weight: 0.9 }
            ],
            requiredEntities: ['device'],
            optionalEntities: ['room', 'mode']
          },
          {
            name: 'TURN_OFF',
            patterns: [
              { regex: /(关闭|关掉|停止|关|turn off|deactivate)/i, weight: 1.0 },
              { regex: /(关闭.*灯|关灯)/i, weight: 0.9 },
              { regex: /(关闭.*空调|关空调)/i, weight: 0.9 }
            ],
            requiredEntities: ['device'],
            optionalEntities: ['room', 'mode']
          },
          {
            name: 'TOGGLE',
            patterns: [
              { regex: /(切换|toggle|开关)/i, weight: 0.8 }
            ],
            requiredEntities: ['device'],
            optionalEntities: ['room']
          }
        ]
      },
      adjustment: {
        intents: [
          {
            name: 'INCREASE',
            patterns: [
              { regex: /(调高|提高|增加|调大|升高|turn up|increase|higher)/i, weight: 1.0 },
              { regex: /(温度.*高|亮度.*高)/i, weight: 0.7 },
              { regex: /(再.*热|再.*亮)/i, weight: 0.6 }
            ],
            requiredEntities: ['parameter'],
            optionalEntities: ['value', 'device', 'room']
          },
          {
            name: 'DECREASE',
            patterns: [
              { regex: /(调低|降低|减少|调小|降低|turn down|decrease|lower)/i, weight: 1.0 },
              { regex: /(温度.*低|亮度.*低)/i, weight: 0.7 },
              { regex: /(再.*凉|再.*暗)/i, weight: 0.6 }
            ],
            requiredEntities: ['parameter'],
            optionalEntities: ['value', 'device', 'room']
          },
          {
            name: 'SET_VALUE',
            patterns: [
              { regex: /(设置|设定|调到|改成|set to|adjust to)/i, weight: 1.0 },
              { regex: /(\d+度|\d+%)/i, weight: 0.5 }
            ],
            requiredEntities: ['parameter', 'value'],
            optionalEntities: ['device', 'room', 'mode']
          }
        ]
      },
      mode_control: {
        intents: [
          {
            name: 'ENABLE_ECO',
            patterns: [
              { regex: /(节能|省电|eco|低碳|环保)/i, weight: 1.0 },
              { regex: /(节能模式|省电模式)/i, weight: 0.9 }
            ],
            requiredEntities: [],
            optionalEntities: ['device', 'room']
          },
          {
            name: 'SET_MODE',
            patterns: [
              { regex: /(模式|mode)/i, weight: 0.8 },
              { regex: /(制冷|制热|除湿|送风)/i, weight: 0.7 }
            ],
            requiredEntities: ['mode'],
            optionalEntities: ['device', 'room']
          },
          {
            name: 'SET_SLEEP_MODE',
            patterns: [
              { regex: /(睡眠模式|sleep mode)/i, weight: 1.0 },
              { regex: /(睡前|睡觉前)/i, weight: 0.6 }
            ],
            requiredEntities: [],
            optionalEntities: ['device', 'room']
          }
        ]
      },
      scene_control: {
        intents: [
          {
            name: 'SCENE_HOME',
            patterns: [
              { regex: /(回家模式|到家|i.m home|欢迎回家)/i, weight: 1.0 },
              { regex: /(我回来了|开门)/i, weight: 0.6 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'SCENE_AWAY',
            patterns: [
              { regex: /(离家模式|出门|leaving|离开)/i, weight: 1.0 },
              { regex: /(我走了|没人在家)/i, weight: 0.6 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'SCENE_SLEEP',
            patterns: [
              { regex: /(睡眠模式|睡觉|sleep|晚安)/i, weight: 1.0 },
              { regex: /(准备睡|要睡了)/i, weight: 0.6 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'SCENE_MOVIE',
            patterns: [
              { regex: /(影院模式|电影模式|看电影|movie mode)/i, weight: 1.0 },
              { regex: /(看电视|观影)/i, weight: 0.6 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'SCENE_READING',
            patterns: [
              { regex: /(阅读模式|看书|学习模式|reading mode)/i, weight: 1.0 },
              { regex: /(工作|办公)/i, weight: 0.5 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'SCENE_PARTY',
            patterns: [
              { regex: /(派对模式|聚会模式|party mode)/i, weight: 1.0 },
              { regex: /(客人|招待)/i, weight: 0.5 }
            ],
            requiredEntities: [],
            optionalEntities: []
          }
        ]
      },
      query: {
        intents: [
          {
            name: 'QUERY_STATUS',
            patterns: [
              { regex: /(状态|情况|怎么样|status)/i, weight: 0.9 },
              { regex: /(现在.*状态|当前.*状态)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: ['device', 'room']
          },
          {
            name: 'QUERY_ENERGY',
            patterns: [
              { regex: /(能耗|电量|用电|energy|power)/i, weight: 1.0 },
              { regex: /(用了多少电|电费)/i, weight: 0.8 }
            ],
            requiredEntities: [],
            optionalEntities: ['time_period', 'device', 'room']
          },
          {
            name: 'QUERY_CARBON',
            patterns: [
              { regex: /(碳足迹|碳排放|碳强度|carbon)/i, weight: 1.0 },
              { regex: /(环保情况|低碳|绿色)/i, weight: 0.7 }
            ],
            requiredEntities: [],
            optionalEntities: ['time_period']
          },
          {
            name: 'QUERY_REPORT',
            patterns: [
              { regex: /(报告|统计|报表|report)/i, weight: 1.0 },
              { regex: /(查看.*情况|查看.*数据)/i, weight: 0.7 }
            ],
            requiredEntities: [],
            optionalEntities: ['time_period', 'report_type']
          },
          {
            name: 'QUERY_SUGGESTIONS',
            patterns: [
              { regex: /(建议|推荐|优化|suggest|recommend)/i, weight: 1.0 },
              { regex: /(怎么节能|如何省电|有什么建议)/i, weight: 0.9 }
            ],
            requiredEntities: [],
            optionalEntities: ['device', 'room']
          }
        ]
      },
      scheduling: {
        intents: [
          {
            name: 'SCHEDULE_DEVICE',
            patterns: [
              { regex: /(定时|预约|计划|schedule|timer)/i, weight: 1.0 },
              { regex: /(\d+点.*开|.*点.*关)/i, weight: 0.8 }
            ],
            requiredEntities: ['device', 'time'],
            optionalEntities: ['action', 'room']
          },
          {
            name: 'DELAY_START',
            patterns: [
              { regex: /(延迟|延后|晚一点|delay|later)/i, weight: 1.0 },
              { regex: /(\d+分钟后|\d+小时后)/i, weight: 0.9 }
            ],
            requiredEntities: ['device', 'duration'],
            optionalEntities: ['room']
          },
          {
            name: 'SMART_SCHEDULE',
            patterns: [
              { regex: /(智能调度|自动安排|smart schedule)/i, weight: 1.0 },
              { regex: /(低碳时段|最佳时间)/i, weight: 0.8 }
            ],
            requiredEntities: ['device'],
            optionalEntities: ['duration']
          }
        ]
      },
      automation: {
        intents: [
          {
            name: 'CREATE_AUTOMATION',
            patterns: [
              { regex: /(创建自动化|添加规则|自动执行)/i, weight: 1.0 },
              { regex: /(当.*时|如果.*就)/i, weight: 0.7 }
            ],
            requiredEntities: ['condition', 'action'],
            optionalEntities: ['device', 'room']
          },
          {
            name: 'ENABLE_AUTOMATION',
            patterns: [
              { regex: /(启用自动化|开启自动|enable automation)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: ['automation_name']
          },
          {
            name: 'DISABLE_AUTOMATION',
            patterns: [
              { regex: /(禁用自动化|关闭自动|disable automation)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: ['automation_name']
          }
        ]
      },
      system: {
        intents: [
          {
            name: 'HELP',
            patterns: [
              { regex: /(帮助|help|怎么用|说明)/i, weight: 1.0 },
              { regex: /(你能做什么|有什么功能)/i, weight: 0.9 }
            ],
            requiredEntities: [],
            optionalEntities: ['topic']
          },
          {
            name: 'GREETING',
            patterns: [
              { regex: /(你好|hello|hi|嗨|早上好|晚上好)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'THANKS',
            patterns: [
              { regex: /(谢谢|感谢|thanks|thank you)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'CONFIRM',
            patterns: [
              { regex: /(是的|对|好的|可以|yes|ok|okay|确认)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'DENY',
            patterns: [
              { regex: /(不是|不对|不要|取消|no|cancel|stop)/i, weight: 1.0 }
            ],
            requiredEntities: [],
            optionalEntities: []
          },
          {
            name: 'UNKNOWN',
            patterns: [
              { regex: /.*/i, weight: 0.1 }
            ],
            requiredEntities: [],
            optionalEntities: []
          }
        ]
      }
    };
  }

  buildSynonyms() {
    return {
      device: {
        light: ['灯', '灯光', '电灯', '照明', 'light', 'lamp'],
        air_conditioner: ['空调', '冷气', '暖气', 'ac', 'air conditioner', 'aircon'],
        water_heater: ['热水器', '热水', '热得快', 'water heater'],
        washing_machine: ['洗衣机', '洗衣', 'washer', 'washing machine'],
        refrigerator: ['冰箱', '冰柜', '冷藏', 'fridge', 'refrigerator'],
        tv: ['电视', '电视机', 'tv', 'television'],
        speaker: ['音箱', '音响', '喇叭', 'speaker'],
        humidifier: ['加湿器', '加湿', 'humidifier'],
        purifier: ['净化器', '空气净化器', 'purifier', 'air purifier'],
        curtain: ['窗帘', '窗纱', 'curtain'],
        blind: ['百叶窗', '百叶', 'blind']
      },
      room: {
        living_room: ['客厅', '起居室', '大厅', 'living room', 'living'],
        bedroom: ['卧室', '房间', '卧房', 'bedroom'],
        kitchen: ['厨房', '厨房间', 'kitchen'],
        bathroom: ['卫生间', '厕所', '浴室', '洗手间', 'bathroom', 'restroom'],
        study: ['书房', '工作室', '办公室', 'study', 'office'],
        dining_room: ['餐厅', '饭厅', 'dining room', 'dining'],
        balcony: ['阳台', 'balcony']
      },
      parameter: {
        temperature: ['温度', '气温', 'temperature', 'temp'],
        brightness: ['亮度', '明暗', 'brightness'],
        humidity: ['湿度', 'humidity'],
        fan_speed: ['风速', '风量', 'fan speed'],
        volume: ['音量', '声音', 'volume'],
        color_temp: ['色温', '颜色温度', 'color temperature']
      },
      mode: {
        cool: ['制冷', '冷', 'cool', 'cooling'],
        heat: ['制热', '热', 'heat', 'heating'],
        dry: ['除湿', '干燥', 'dry', 'dehumidify'],
        fan: ['送风', '吹风', 'fan', 'fan only'],
        auto: ['自动', 'auto', 'automatic'],
        eco: ['节能', '省电', 'eco', 'energy saving'],
        sleep: ['睡眠', 'sleep', 'sleeping'],
        turbo: ['强劲', '强力', 'turbo', 'powerful']
      },
      time_period: {
        today: ['今天', '今日', 'today'],
        yesterday: ['昨天', '昨日', 'yesterday'],
        week: ['本周', '这周', 'this week', 'week'],
        last_week: ['上周', 'last week'],
        month: ['本月', '这个月', 'this month', 'month'],
        last_month: ['上月', '上个月', 'last month']
      }
    };
  }

  async recognize(command, context = {}) {
    const results = [];
    const commandLower = command.toLowerCase();

    for (const [category, categoryData] of Object.entries(this.patterns)) {
      for (const intent of categoryData.intents) {
        const matchResult = this.matchIntent(commandLower, intent, context);
        
        if (matchResult.score > this.confidenceThreshold) {
          results.push({
            intent: intent.name,
            category,
            score: matchResult.score,
            matchedPatterns: matchResult.matchedPatterns,
            requiredEntities: intent.requiredEntities,
            optionalEntities: intent.optionalEntities
          });
        }
      }
    }

    results.sort((a, b) => b.score - a.score);

    if (results.length === 0) {
      return {
        intent: 'UNKNOWN',
        score: 0,
        confidence: 0,
        interpretation: '无法理解您的指令，请尝试重新表述'
      };
    }

    const bestMatch = results[0];
    
    return {
      intent: bestMatch.intent,
      category: bestMatch.category,
      score: bestMatch.score,
      confidence: Math.min(bestMatch.score, 1.0),
      alternatives: results.slice(1, 3).map(r => ({
        intent: r.intent,
        score: r.score
      })),
      matchedPatterns: bestMatch.matchedPatterns,
      requiredEntities: bestMatch.requiredEntities,
      optionalEntities: bestMatch.optionalEntities
    };
  }

  matchIntent(command, intent, context) {
    let totalScore = 0;
    const matchedPatterns = [];

    for (const pattern of intent.patterns) {
      const match = command.match(pattern.regex);
      if (match) {
        totalScore += pattern.weight;
        matchedPatterns.push({
          pattern: pattern.regex.source,
          match: match[0],
          weight: pattern.weight
        });
      }
    }

    if (context.previousIntent) {
      totalScore += this.calculateContextBonus(intent.name, context);
    }

    return {
      score: totalScore,
      matchedPatterns
    };
  }

  calculateContextBonus(intentName, context) {
    const contextBonus = 0.2;
    const followUpIntents = {
      'SET_VALUE': ['INCREASE', 'DECREASE', 'TURN_ON', 'TURN_OFF'],
      'QUERY_STATUS': ['QUERY_ENERGY', 'QUERY_CARBON'],
      'CONFIRM': ['TURN_ON', 'TURN_OFF', 'SET_VALUE', 'SCENE_HOME', 'SCENE_AWAY'],
      'DENY': ['HELP', 'UNKNOWN']
    };

    if (followUpIntents[context.previousIntent]?.includes(intentName)) {
      return contextBonus;
    }

    return 0;
  }

  normalizeEntity(type, value) {
    if (!this.synonyms[type]) {
      return value;
    }

    const valueLower = value.toLowerCase().trim();

    for (const [standardName, synonyms] of Object.entries(this.synonyms[type])) {
      if (standardName === valueLower || synonyms.includes(valueLower)) {
        return standardName;
      }
    }

    for (const [standardName, synonyms] of Object.entries(this.synonyms[type])) {
      for (const synonym of synonyms) {
        if (valueLower.includes(synonym) || synonym.includes(valueLower)) {
          return standardName;
        }
      }
    }

    return value;
  }

  getSupportedIntents() {
    const intents = [];
    for (const [category, categoryData] of Object.entries(this.patterns)) {
      for (const intent of categoryData.intents) {
        intents.push({
          name: intent.name,
          category,
          description: this.getIntentDescription(intent.name)
        });
      }
    }
    return intents;
  }

  getIntentDescription(intentName) {
    const descriptions = {
      'TURN_ON': '打开设备',
      'TURN_OFF': '关闭设备',
      'TOGGLE': '切换设备状态',
      'INCREASE': '增加参数值',
      'DECREASE': '减少参数值',
      'SET_VALUE': '设置参数值',
      'ENABLE_ECO': '启用节能模式',
      'SET_MODE': '设置设备模式',
      'SET_SLEEP_MODE': '设置睡眠模式',
      'SCENE_HOME': '激活回家模式',
      'SCENE_AWAY': '激活离家模式',
      'SCENE_SLEEP': '激活睡眠模式',
      'SCENE_MOVIE': '激活影院模式',
      'SCENE_READING': '激活阅读模式',
      'SCENE_PARTY': '激活派对模式',
      'QUERY_STATUS': '查询设备状态',
      'QUERY_ENERGY': '查询能耗数据',
      'QUERY_CARBON': '查询碳足迹',
      'QUERY_REPORT': '查询报告',
      'QUERY_SUGGESTIONS': '获取优化建议',
      'SCHEDULE_DEVICE': '定时控制设备',
      'DELAY_START': '延迟启动',
      'SMART_SCHEDULE': '智能调度',
      'CREATE_AUTOMATION': '创建自动化规则',
      'ENABLE_AUTOMATION': '启用自动化',
      'DISABLE_AUTOMATION': '禁用自动化',
      'HELP': '获取帮助',
      'GREETING': '问候',
      'THANKS': '感谢',
      'CONFIRM': '确认',
      'DENY': '拒绝',
      'UNKNOWN': '未知意图'
    };
    return descriptions[intentName] || intentName;
  }
}

module.exports = IntentRecognizer;
