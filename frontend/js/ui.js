class UIManager {
  constructor() {
    this.currentPage = 'dashboard';
    this.pollingInterval = null;
  }

  init() {
    this.setupNavigation();
    this.setupEventListeners();
    this.startDataPolling();
  }

  setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    
    navItems.forEach(item => {
      item.addEventListener('click', () => {
        const pageId = item.dataset.page;
        this.navigateTo(pageId);
      });
    });
  }

  navigateTo(pageId) {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.remove('active');
      if (item.dataset.page === pageId) {
        item.classList.add('active');
      }
    });

    document.querySelectorAll('.page').forEach(page => {
      page.classList.remove('active');
      if (page.id === `page-${pageId}`) {
        page.classList.add('active');
      }
    });

    this.currentPage = pageId;
    this.loadPageData(pageId);
  }

  async loadPageData(pageId) {
    switch (pageId) {
      case 'dashboard':
        await this.loadDashboardData();
        break;
      case 'devices':
        await loadDevices();
        await this.loadFilterOptions();
        break;
      case 'scenes':
        await loadScenes();
        break;
      case 'carbon':
        await loadCarbonReport('day');
        break;
      case 'assistant':
        break;
      case 'reports':
        break;
    }
  }

  async loadDashboardData() {
    await Promise.all([
      loadSummary(),
      loadDevices(),
      loadCarbonData(),
      loadRecommendations()
    ]);
  }

  async loadFilterOptions() {
    const roomFilter = document.getElementById('roomFilter');
    const typeFilter = document.getElementById('typeFilter');

    if (roomFilter) {
      const rooms = [
        { value: 'living_room', label: '客厅' },
        { value: 'bedroom', label: '卧室' },
        { value: 'kitchen', label: '厨房' },
        { value: 'bathroom', label: '浴室' },
        { value: 'study', label: '书房' }
      ];

      roomFilter.innerHTML = '<option value="">所有房间</option>' +
        rooms.map(r => `<option value="${r.value}">${r.label}</option>`).join('');

      roomFilter.addEventListener('change', async () => {
        const filters = {
          room: roomFilter.value || undefined,
          type: typeFilter?.value || undefined
        };
        const result = await API.getDevices(filters);
        if (result.success) {
          renderDevicesGrid(result.data.devices);
        }
      });
    }

    if (typeFilter) {
      const types = [
        { value: 'light', label: '灯光' },
        { value: 'air_conditioner', label: '空调' },
        { value: 'refrigerator', label: '冰箱' },
        { value: 'washing_machine', label: '洗衣机' },
        { value: 'water_heater', label: '热水器' }
      ];

      typeFilter.innerHTML = '<option value="">所有类型</option>' +
        types.map(t => `<option value="${t.value}">${t.label}</option>`).join('');

      typeFilter.addEventListener('change', async () => {
        const filters = {
          room: roomFilter?.value || undefined,
          type: typeFilter.value || undefined
        };
        const result = await API.getDevices(filters);
        if (result.success) {
          renderDevicesGrid(result.data.devices);
        }
      });
    }
  }

  setupEventListeners() {
    const refreshBtn = document.getElementById('refreshBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        this.loadPageData(this.currentPage);
        Toast.info('正在刷新数据...');
      });
    }

    const createSceneBtn = document.getElementById('createSceneBtn');
    if (createSceneBtn) {
      createSceneBtn.addEventListener('click', () => {
        Toast.info('场景创建功能开发中...');
      });
    }

    const carbonPeriodFilter = document.getElementById('carbonPeriodFilter');
    if (carbonPeriodFilter) {
      carbonPeriodFilter.addEventListener('change', async () => {
        await loadCarbonReport(carbonPeriodFilter.value);
      });
    }

    const exportCarbonReport = document.getElementById('exportCarbonReport');
    if (exportCarbonReport) {
      exportCarbonReport.addEventListener('click', () => {
        Toast.info('报告导出功能开发中...');
      });
    }

    const generateReportBtn = document.getElementById('generateReportBtn');
    if (generateReportBtn) {
      generateReportBtn.addEventListener('click', () => {
        Toast.info('报告生成功能开发中...');
      });
    }

    const clearChatBtn = document.getElementById('clearChatBtn');
    if (clearChatBtn) {
      clearChatBtn.addEventListener('click', () => {
        this.clearChat();
      });
    }
  }

  clearChat() {
    const chatMessages = document.getElementById('chatMessages');
    if (chatMessages) {
      chatMessages.innerHTML = `
        <div class="message assistant-message">
          <div class="message-avatar">🤖</div>
          <div class="message-content">
            <div class="message-text">对话已清空。我可以帮您：</div>
            <div class="message-quick-actions">
              <button class="quick-action" data-action="打开客厅灯">💡 打开客厅灯</button>
              <button class="quick-action" data-action="查看当前能耗">📊 查看能耗</button>
              <button class="quick-action" data-action="有什么节能建议">💡 节能建议</button>
              <button class="quick-action" data-action="激活回家模式">🏠 回家模式</button>
            </div>
          </div>
          <div class="message-time">现在</div>
        </div>
      `;
      this.setupQuickActions();
    }
  }

  setupQuickActions() {
    document.querySelectorAll('.quick-action').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        if (action) {
          await this.sendMessage(action);
        }
      });
    });

    document.querySelectorAll('.quick-command').forEach(item => {
      item.addEventListener('click', async () => {
        const command = item.dataset.command;
        if (command) {
          await this.sendMessage(command);
        }
      });
    });

    document.querySelectorAll('.scene-shortcut').forEach(item => {
      item.addEventListener('click', async () => {
        const scene = item.dataset.scene;
        if (scene) {
          const sceneNames = {
            home: '回家模式',
            away: '离家模式',
            sleep: '睡眠模式',
            movie: '影院模式'
          };
          await this.sendMessage(`激活${sceneNames[scene] || scene}`);
        }
      });
    });
  }

  async sendMessage(message) {
    if (!message.trim()) return;

    const chatMessages = document.getElementById('chatMessages');
    const chatInput = document.getElementById('chatInput');

    if (!chatMessages) return;

    chatMessages.innerHTML += `
      <div class="message user-message">
        <div class="message-avatar">👤</div>
        <div class="message-content">
          <div class="message-text">${this.escapeHtml(message)}</div>
        </div>
        <div class="message-time">${formatTime(Date.now())}</div>
      </div>
    `;

    chatMessages.scrollTop = chatMessages.scrollHeight;

    if (chatInput) {
      chatInput.value = '';
    }

    const thinkingId = `thinking-${Date.now()}`;
    chatMessages.innerHTML += `
      <div class="message assistant-message" id="${thinkingId}">
        <div class="message-avatar">🤖</div>
        <div class="message-content">
          <div class="message-text"><span class="loading"></span> 正在处理...</div>
        </div>
        <div class="message-time">${formatTime(Date.now())}</div>
      </div>
    `;
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
      const result = await API.parseNLP(message);
      
      const thinkingElement = document.getElementById(thinkingId);
      if (thinkingElement) {
        thinkingElement.remove();
      }

      let responseText = this.generateResponse(result, message);
      
      chatMessages.innerHTML += `
        <div class="message assistant-message">
          <div class="message-avatar">🤖</div>
          <div class="message-content">
            <div class="message-text">${responseText}</div>
            ${this.generateActionButtons(result)}
          </div>
          <div class="message-time">${formatTime(Date.now())}</div>
        </div>
      `;

      this.executeNLPActions(result);
      
    } catch (error) {
      const thinkingElement = document.getElementById(thinkingId);
      if (thinkingElement) {
        thinkingElement.remove();
      }

      chatMessages.innerHTML += `
        <div class="message assistant-message">
          <div class="message-avatar">🤖</div>
          <div class="message-content">
            <div class="message-text">抱歉，处理您的指令时出现了问题。请稍后再试。</div>
          </div>
          <div class="message-time">${formatTime(Date.now())}</div>
        </div>
      `;
    }

    chatMessages.scrollTop = chatMessages.scrollHeight;
    this.setupQuickActions();
  }

  generateResponse(result, originalMessage) {
    if (!result.success && !result.data) {
      return '我不太理解您的指令，请尝试重新表述。您可以说："打开客厅灯"、"设置空调到26度"等。';
    }

    const data = result.data || result;
    const intent = data.intent;
    const entities = data.entities || [];
    const actions = data.actions || [];

    const devices = entities.filter(e => e.type === 'device').map(e => e.value);
    const rooms = entities.filter(e => e.type === 'room').map(e => e.value);
    const numbers = entities.filter(e => e.type === 'number');

    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const roomStr = rooms.length > 0 ? `${rooms.join('、')}的` : '';

    switch (intent) {
      case 'TURN_ON':
        return `好的，正在打开${roomStr}${deviceStr}。`;
      
      case 'TURN_OFF':
        return `好的，正在关闭${roomStr}${deviceStr}。`;
      
      case 'INCREASE':
        const incParam = entities.find(e => e.type === 'parameter')?.value || '参数';
        const incValue = numbers[0]?.value;
        return `好的，正在${incValue ? `增加 ${incValue}` : '调高'}${incParam}。`;
      
      case 'DECREASE':
        const decParam = entities.find(e => e.type === 'parameter')?.value || '参数';
        const decValue = numbers[0]?.value;
        return `好的，正在${decValue ? `减少 ${decValue}` : '调低'}${decParam}。`;
      
      case 'SET_VALUE':
        const setParam = entities.find(e => e.type === 'parameter')?.value || '参数';
        const setValue = numbers[0]?.value;
        const setMode = entities.find(e => e.type === 'mode')?.value;
        if (setValue !== undefined) {
          return `好的，正在将${roomStr}${deviceStr}的${setParam}设置为 ${setValue}。`;
        }
        if (setMode) {
          return `好的，正在将${roomStr}${deviceStr}设置为${setMode}模式。`;
        }
        return '好的，正在设置...';
      
      case 'ENABLE_ECO':
        return `好的，正在为${roomStr}${deviceStr}启用节能模式。这将帮助您减少碳排放。`;
      
      case 'SCENE_HOME':
        return '欢迎回家！正在激活回家模式：打开主要照明，调节空调到舒适温度。';
      
      case 'SCENE_AWAY':
        return '好的，正在激活离家模式：关闭所有非必要设备，确保安全。';
      
      case 'SCENE_SLEEP':
        return '好的，正在激活睡眠模式：关闭主照明，降低空调温度，为您营造舒适的睡眠环境。';
      
      case 'SCENE_MOVIE':
        return '好的，正在激活影院模式：调暗灯光，关闭其他噪音设备，享受您的观影时光！';
      
      case 'SCENE_READING':
        return '好的，正在激活阅读模式：开启护眼照明，优化阅读环境。';
      
      case 'QUERY_STATUS':
        return this.generateStatusResponse(devices, rooms);
      
      case 'QUERY_ENERGY':
        return '正在查询能耗数据... 您今天已使用约 12.5 kWh 电量，预计产生约 5.0 kg CO₂ 碳排放。';
      
      case 'QUERY_CARBON':
        return '正在查询碳足迹数据... 您本周的碳排放量比上周减少了 15%，做得很好！';
      
      case 'QUERY_REPORT':
        return '正在生成报告... 您可以在"报告"页面查看详细的碳足迹和能耗分析报告。';
      
      case 'QUERY_SUGGESTIONS':
        return this.generateSuggestionsResponse();
      
      case 'GREETING':
        return '您好！我是您的智能家居碳足迹优化助手。我可以帮您控制设备、查看能耗、提供节能建议。您需要什么帮助？';
      
      case 'THANKS':
        return '不客气！如果您有其他需要，随时告诉我。记得关注碳强度，在低碳时段使用高能耗设备哦！';
      
      case 'HELP':
        return `我可以帮您：
• 控制设备："打开客厅灯"、"关闭空调"
• 调节参数："把温度调到26度"、"调亮灯光"
• 场景控制："我回家了"、"准备睡觉"
• 查询数据："查看今日能耗"、"查看碳足迹"
• 获取建议："有什么节能建议"`;
      
      case 'UNKNOWN':
        return '我不太理解您的指令。您可以尝试说："打开客厅灯"、"设置空调到26度"、"查看能耗"等。或者说"帮助"查看我能做什么。';
      
      default:
        return `已收到您的指令："${originalMessage}"。正在处理...`;
    }
  }

  generateStatusResponse(devices, rooms) {
    const deviceStr = devices.length > 0 ? devices.join('、') : '设备';
    const roomStr = rooms.length > 0 ? `${rooms.join('、')}的` : '';
    
    if (devices.length > 0 || rooms.length > 0) {
      return `正在查询${roomStr}${deviceStr}的状态...`;
    }
    
    return `当前系统状态：
• 活跃设备：8 台
• 总功率：2,450 W
• 今日能耗：12.5 kWh
• 今日碳排放：5.0 kg CO₂`;
  }

  generateSuggestionsResponse() {
    return `根据当前情况，我有以下节能建议：

1. **当前碳强度较高**（450 g CO₂/kWh），建议关闭非必要的空调设备，或适当提高温度设定值。

2. **客厅无人超过30分钟**，检测到客厅长时间无人，建议关闭照明和空调。

3. **夜间低碳时段提示**：今晚22:00至次日6:00是电网低碳时段，适合安排洗衣机、电热水器等设备运行。

这些建议预计可帮助您减少约 2.5 kg CO₂ 碳排放。`;
  }

  generateActionButtons(result) {
    const data = result.data || result;
    const intent = data.intent;
    const actions = data.actions || [];

    if (actions.length === 0) return '';

    const needsConfirmation = ['TURN_OFF', 'SET_VALUE', 'SCENE_AWAY'].includes(intent);
    
    if (needsConfirmation) {
      return `
        <div class="message-quick-actions" style="margin-top: 12px;">
          <button class="quick-action" data-action="confirm">✅ 确认执行</button>
          <button class="quick-action" data-action="cancel">❌ 取消</button>
        </div>
      `;
    }

    return '';
  }

  async executeNLPActions(result) {
    const data = result.data || result;
    const actions = data.actions || [];
    const entities = data.entities || [];

    for (const action of actions) {
      try {
        await this.executeSingleAction(action, entities);
      } catch (error) {
        console.error('Action execution failed:', error);
      }
    }
  }

  async executeSingleAction(action, entities) {
    const devices = entities.filter(e => e.type === 'device');
    const rooms = entities.filter(e => e.type === 'room');
    const numbers = entities.filter(e => e.type === 'number');
    const modes = entities.filter(e => e.type === 'mode');

    switch (action.action) {
      case 'turn_on':
      case 'turn_off':
      case 'toggle':
        if (devices.length === 0 && rooms.length === 0) {
          Toast.warning('请指定要控制的设备');
          return;
        }
        Toast.info('正在执行设备控制...');
        break;

      case 'set_parameter':
      case 'adjust_parameter':
        Toast.info('正在调整参数...');
        break;

      case 'set_mode':
      case 'enable_eco_mode':
        Toast.info('正在设置模式...');
        break;

      case 'activate_scene':
        Toast.info(`正在激活 ${action.scene} 模式...`);
        break;

      case 'query':
        Toast.info('正在查询数据...');
        break;
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  startDataPolling() {
    this.pollingInterval = setInterval(async () => {
      if (this.currentPage === 'dashboard') {
        await loadSummary();
      }
    }, CONFIG.polling.interval);
  }

  stopDataPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }
}

const uiManager = new UIManager();

function setupChatInput() {
  const chatInput = document.getElementById('chatInput');
  const sendBtn = document.getElementById('sendBtn');

  if (chatInput) {
    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        uiManager.sendMessage(chatInput.value);
      }
    });
  }

  if (sendBtn) {
    sendBtn.addEventListener('click', () => {
      if (chatInput) {
        uiManager.sendMessage(chatInput.value);
      }
    });
  }
}

function setupVoiceInput() {
  const voiceBtn = document.getElementById('voiceBtn');
  
  if (!voiceBtn) return;

  if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'zh-CN';

    voiceBtn.addEventListener('click', () => {
      if (voiceBtn.classList.contains('active')) {
        recognition.stop();
        voiceBtn.classList.remove('active');
      } else {
        recognition.start();
        voiceBtn.classList.add('active');
        Toast.info('正在听您说话...');
      }
    });

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      uiManager.sendMessage(transcript);
      voiceBtn.classList.remove('active');
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      voiceBtn.classList.remove('active');
      Toast.error('语音识别失败，请重试');
    };

    recognition.onend = () => {
      voiceBtn.classList.remove('active');
    };
  } else {
    voiceBtn.style.display = 'none';
  }
}
