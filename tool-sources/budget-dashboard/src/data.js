// Register window.CircleBudgetReader from the 'budget-reader-ready' document event.
// Its read-only fetchSnapshot() returns one complete department history, with money
// in yuan (up to two decimals). A dated BR number supplies its submission date.
// BR amounts are already approved. Contracts, releases and acceptances have their own business dates.
(function () {
  'use strict';

  const sampleDate = '2026-11-29';
  const sampleYear = Number(sampleDate.slice(0, 4));

  function buildSample() {
    const snapshot = {
      asOf: sampleDate,
      currency: 'CNY',
      department: { id: 'D-RD', name: '研发工程部' },
      years: [2021, 2022, 2023, 2024, 2025, sampleYear],
      groups: [
        { id: 'G-01', name: '平台与基础设施' },
        { id: 'G-02', name: '产品工程' },
        { id: 'G-03', name: '试验与验证' }
      ],
      projects: [
        { id: 'P-M01', groupId: 'G-01', name: '云岭26C' },
        { id: 'P-01', parentId: 'P-M01', name: '雾川26B', brLifetimeLimit: 10800000 },
        { id: 'P-02', parentId: 'P-M01', name: '雾川26B-G1', brLifetimeLimit: 5800000 },
        { id: 'P-03', groupId: 'G-02', name: '砾原26C', brLifetimeLimit: 8700000 },
        { id: 'P-04', groupId: 'G-02', name: '松湾27A', brLifetimeLimit: 3800000 },
        { id: 'P-M02', groupId: 'G-03', name: '远川27C' },
        { id: 'P-05', parentId: 'P-M02', name: '青屿27B', brLifetimeLimit: 6100000 },
        { id: 'P-06', parentId: 'P-M02', name: '青屿27B-G1', brLifetimeLimit: 5000000 }
      ],
      categories: ['外饰', '内饰', '车身底盘', '电子电器', '智能驾驶', '热管理'],
      items: [], allocations: [], brs: [], contracts: [], acceptances: []
    };
    // Every other sample item belongs to 电子电器.
    const sampleCategories = {
      外饰: [7, 9, 59, 70, 75], 内饰: [10, 12, 66, 84, 86], 车身底盘: [3, 11, 65, 68, 74, 79, 80, 85],
      智能驾驶: [1, 6, 8, 13, 17, 19, 29, 34, 38, 45, 46, 51, 56, 57], 热管理: [24, 42, 63, 73, 77, 78, 81]
    };
    const sampleCategory = id => Object.keys(sampleCategories).find(name => sampleCategories[name].includes(Number(id.slice(2)))) ?? '电子电器';

    // Sample planning amounts are written in 万元 for legibility. Convert once on entry.
    const yuan = tenThousands => Math.round(tenThousands * 10000);
    // Each row supplies the lifetime BR ceiling and the current year's acceptance budget.
    // Earlier years are represented by their actual acceptance transactions.
    const itemPlans = [
      ['I-01', 'P-01', '计算节点扩容', 483.88, 110.88],
      ['I-02', 'P-01', '软件许可与运维', 140.24, 27.44],
      ['I-03', 'P-02', '高速采集设备', 420, 160],
      ['I-04', 'P-02', '数据治理服务', 145, 48],
      ['I-05', 'P-03', '控制板样机试制', 620, 186],
      ['I-06', 'P-03', '功能安全技术服务', 232, 78],
      ['I-07', 'P-04', '光学模组样件', 245, 95],
      ['I-08', 'P-04', '标定与算法验证', 122, 58],
      ['I-09', 'P-05', '环境耐久试验', 410, 124],
      ['I-10', 'P-05', '第三方认证检测', 180, 54],
      ['I-11', 'P-06', '台架与工装加工', 326.7, 78.6329],
      ['I-12', 'P-06', '量测系统校准', 73.72, 13.62],
      ['I-13', 'P-01', '仿真服务器采购', 52.2, 16.4031],
      ['I-14', 'P-01', '编译与分析授权', 6.5, 4],
      ['I-15', 'P-01', '工具链维护续约', 60, 2],
      ['I-16', 'P-01', '计算节点网络升级', 147.7, 2],
      ['I-17', 'P-01', '仿真存储盘组', 7.8, 6.0],
      ['I-18', 'P-01', '服务器互连线缆', 4.2, 3.0],
      ['I-19', 'P-01', '台架数据回放设备', 9.1, 4.2444],
      ['I-20', 'P-01', '车载数据转接模块', 6.2, 4.6],
      ['I-21', 'P-01', '试验数据备份介质', 4.6, 1.98],
      ['I-22', 'P-01', '交换机端口扩展', 7.3, 3.7],
      ['I-23', 'P-01', '机柜功耗监测', 4.8, 3.4],
      ['I-24', 'P-01', '环境温控采样器', 4.2, 1.852],
      ['I-25', 'P-01', '硬件在环接口卡', 9.8, 7.6],
      ['I-26', 'P-01', '开发板调试探针', 4.8, 2.478],
      ['I-27', 'P-01', '工位电源与配电', 5.9, 4.0],
      ['I-28', 'P-01', '网络授时模块', 5.1, 1.5],
      ['I-29', 'P-01', '仿真模型工具许可', 5.9, 4.7],
      ['I-30', 'P-01', '缺陷跟踪授权', 3.2, 2.2],
      ['I-31', 'P-01', '版本归档服务', 4.6, 3.0],
      ['I-32', 'P-01', '测试日志解析服务', 4.9, 3.5],
      ['I-33', 'P-01', '高速以太网收发卡', 2.96, 2.96],
      ['I-34', 'P-01', '实时仿真目标机', 6.38, 6.38],
      ['I-35', 'P-01', '毫秒级信号转发器', 3.6, 1.36],
      ['I-36', 'P-01', '高速总线隔离模块', 2.72, 2.72],
      ['I-37', 'P-01', '固态存储缓存盘', 4.32, 4.32],
      ['I-38', 'P-01', '并行计算加速卡', 7.04, 7.04],
      ['I-39', 'P-01', '光纤配线架', 3.16, 0.36],
      ['I-40', 'P-01', '机架式不间断电源', 3.88, 3.88],
      ['I-41', 'P-01', '台架信号调理板', 2.6, 2.6],
      ['I-42', 'P-01', '仿真机液冷散热单元', 5.62, 5.62],
      ['I-43', 'P-01', '车载接口线束', 2.62, 1.311],
      ['I-44', 'P-01', '数据归档磁带单元', 3.84, 1.7207],
      ['I-45', 'P-01', '道路场景预处理软件', 4.06, 4.06],
      ['I-46', 'P-01', '控制模型版本管理工具', 2.88, 2.88],
      ['I-47', 'P-01', '代码覆盖率分析许可', 4.6, 3.2],
      ['I-48', 'P-01', '自动化构建代理', 2.12, 2.12],
      ['I-49', 'P-01', '标定文件比对工具', 2.62, 2.62],
      ['I-50', 'P-01', '故障注入测试许可', 3.84, 3.84],
      ['I-51', 'P-01', '场景回归执行器', 4.16, 1.7914],
      ['I-52', 'P-01', '车载以太网协议分析工具', 3.08, 3.08],
      ['I-53', 'P-01', '软硬件接口一致性测试', 3.6, 1.2],
      ['I-54', 'P-01', '高精度时钟同步卡', 3.92, 0.32],
      ['I-55', 'P-01', '数据总线桥接器', 3.12, 1.4994],
      ['I-56', 'P-01', '车载日志脱敏服务', 1.84, 1.84],
      ['I-57', 'P-01', '样车远程数据回传', 1.6, 1.6],
      ['I-58', 'P-01', '虚拟台架配置维护', 2.9, 1.2],
      ['I-59', 'P-06', '三坐标定位夹具', 3.96, 3.96],
      ['I-60', 'P-06', '线束通断检测工装', 2.88, 2.88],
      ['I-61', 'P-06', '控制器烧录夹具', 2.2, 2.2],
      ['I-62', 'P-06', '端子插拔耐久台', 6.12, 6.12],
      ['I-63', 'P-06', '热冲击样件托架', 2.22, 2.22],
      ['I-64', 'P-06', '高温线束转接盘', 2.74, 2.74],
      ['I-65', 'P-06', '振动台安装底板', 4.96, 4.0899],
      ['I-66', 'P-06', '工装快速定位销', 1.68, 1.68],
      ['I-67', 'P-06', '屏蔽接地测试治具', 2.3, 2.3],
      ['I-68', 'P-06', '车门循环加载夹具', 7.02, 5.6859],
      ['I-69', 'P-06', '工况切换继电器箱', 5.12, 4.3079],
      ['I-70', 'P-06', '防水检漏堵头', 1.84, 1.84],
      ['I-71', 'P-06', '连接器防错导向板', 1.96, 1.96],
      ['I-72', 'P-06', '电源老化测试负载', 6.28, 6.28],
      ['I-73', 'P-06', '水冷回路测试歧管', 3.8, 3.8],
      ['I-74', 'P-06', '试验台急停联锁', 4.42, 3.7239],
      ['I-75', 'P-06', '可调样件夹持臂', 2.32, 1.2759],
      ['I-76', 'P-06', '量程切换校验模块', 2.84, 1.4479],
      ['I-77', 'P-06', '温度传感器校准', 1.86, 1.26],
      ['I-78', 'P-06', '压力传感器校准', 2.48, 1.78],
      ['I-79', 'P-06', '扭矩仪溯源检定', 2.1, 2.1],
      ['I-80', 'P-06', '振动传感器比对', 2.52, 1.42],
      ['I-81', 'P-06', '流量计标定', 1.92, 1.92],
      ['I-82', 'P-06', '高压探头计量校验', 2.54, 2.54],
      ['I-83', 'P-06', '绝缘电阻表检定', 1.66, 1.16],
      ['I-84', 'P-06', '位移测量系统校验', 1.88, 1.88],
      ['I-85', 'P-06', '台架承载安全复核', 3.5, 1.7018],
      ['I-86', 'P-06', '试验舱照明改造', 1.2, 1.2],
      ['I-87', 'P-06', '可编程负载维护', 2.22, 1.2339],
      ['I-88', 'P-06', '工位防静电检测', 1.04, 1.04]
    ];
    for (const [id, projectId, name, brLimit, annualAmount] of itemPlans) {
      snapshot.items.push({ id, projectId, name, category: sampleCategory(id), brLifetimeLimit: yuan(brLimit) });
      snapshot.allocations.push({ id: 'A-' + sampleYear + '-' + id, year: sampleYear, itemId: id, amount: yuan(annualAmount) });
    }

    const annualNumbers = new Map();
    const dailyNumbers = new Map();
    const contractPrefixes = new Map();
    function addBr(itemId, year, submissionDay, amount, releases = []) {
      const serial = (annualNumbers.get(year) || 0) + 1;
      annualNumbers.set(year, serial);
      const number = String(serial).padStart(3, '0');
      const day = submissionDay.replaceAll('-', '');
      const dailySerial = (dailyNumbers.get(day) || 0) + 1;
      dailyNumbers.set(day, dailySerial);
      const id = 'BR' + day + String(dailySerial).padStart(4, '0');
      contractPrefixes.set(id, 'HT-' + year + '-' + number);
      snapshot.brs.push({
        id, itemId, year, amount: yuan(amount),
        releases: releases.map(([date, value]) => ({ date, amount: yuan(value) }))
      });
      return id;
    }
    function addContract(brId, suffix, title, signedAt, amount, closedAt, acceptanceStages) {
      const id = contractPrefixes.get(brId) + '-' + suffix;
      snapshot.contracts.push({ id, brId, title, signedAt, amount: yuan(amount), closedAt: closedAt || null });
      acceptanceStages.forEach(([date, value], index) => {
        snapshot.acceptances.push({
          id: id.replace('HT-', 'YS-') + '-' + (index + 1),
          contractId: id, date, amount: yuan(value)
        });
      });
    }

    // Earlier cycles include new projects, normal year-end deliveries and multi-year contracts.
    const historicApprovals = [
      [140.80, 167.44, 187.46], [45.59, 52.64, 61.75], [77.28, 87.22, 108.10], [23.04, 31.68, 35.69],
      [99.00, 137.75, 148.52], [38.22, 45.58, 57.60], [0, 54.56, 68.04], [0, 21.58, 38.28],
      [63.75, 79.20, 100.70], [29.92, 38.00, 41.86], [68.04, 87.36, 97.01], [16.74, 18.90, 24.00]
    ];
    const firstMonths = ['02-01', '01-14', '04-06', '06-13', '02-09', '05-11',
      '03-04', '07-08', '03-17', '06-01', '04-15', '01-20'];
    const deliveryMonths = ['06-18', '03-24', '08-12', '09-16', '07-22', '08-09',
      '06-12', '09-22', '07-19', '09-08', '08-26', '05-20'];
    const finalMonths = ['10-16', '11-14', '12-05', '11-22', '11-28', '12-08',
      '09-17', '11-04', '12-12', '11-19', '12-18', '10-25'];
    const portions = [62, 50, 42, 35, 55, 42, 65, 32, 38, 48, 58, 55];
    const roundPlan = value => Math.round(value * 100) / 100;
    for (let y = 0; y < 3; y += 1) {
      const year = 2023 + y;
      historicApprovals.forEach((approvals, i) => {
        const base = itemPlans[i];
        const owner = year === 2023 && base[0] === 'I-01' ? itemPlans.find(plan => plan[0] === 'I-16') :
          year === 2024 && base[0] === 'I-02' ? itemPlans.find(plan => plan[0] === 'I-15') : base;
        const [itemId, , name] = owner;
        const amount = approvals[y];
        if (!amount) return;
        const submissionDay = year + '-' + firstMonths[i];
        const brId = addBr(itemId, year, submissionDay, amount);
        const signedAt = submissionDay.slice(0, -2) + String(Number(submissionDay.slice(-2)) + 7).padStart(2, '0');
        const contractAmount = roundPlan(amount * (0.96 + ((i + y) % 4) / 100));
        const firstAmount = roundPlan(contractAmount * portions[i] / 100);
        const tail = roundPlan(contractAmount - firstAmount);
        if (year === 2023 && itemId === 'I-09') {
          addContract(brId, '01', '环境耐久长期跟踪试验', signedAt, 32.80, '2025-04-16', [
            ['2023-07-19', 14.94], ['2024-03-18', 9.36], ['2025-04-16', 8.50]
          ]);
          addContract(brId, '02', '低温循环应力监测', signedAt, 18.40, '2024-03-18', [
            ['2023-07-19', 8.32], ['2024-03-18', 10.08]
          ]);
          addContract(brId, '03', '耐久失效复测与报告', signedAt, 10.00, '2025-04-16', [
            ['2024-03-18', 3.20], ['2025-04-16', 6.80]
          ]);
          return;
        }
        const crossesYear = (i + y) % 4 === 0;
        const finalDate = crossesYear ? (year + 1) + '-0' + (1 + ((i + y) % 3)) + '-18' : year + '-' + finalMonths[i];
        addContract(brId, '01', name + '年度合同', signedAt, contractAmount, finalDate, [
          [year + '-' + deliveryMonths[i], firstAmount], [finalDate, tail]
        ]);
      });
    }

    // The current cycle has multiple BRs per item, split purchasing, staged delivery,
    // an uncontracted BR, explicit releases and closed contracts with partial acceptance.
    let br = addBr('I-01', 2026, '2026-01-14', 156.8);
    addContract(br, '01', '训练服务器与网络配件', '2026-02-02', 105.6, '2026-08-20', [
      ['2026-04-17', 63.36], ['2026-08-20', 42.24]
    ]);
    addContract(br, '02', '存储阵列与部署服务', '2026-02-11', 30, null, [
      ['2026-06-12', 20], ['2026-10-23', 5]
    ]);
    addContract(br, '03', '双控制器存储扩展柜', '2026-02-11', 12, '2026-10-23', [
      ['2026-06-12', 8.8], ['2026-10-23', 3.2]
    ]);
    addContract(br, '04', '机架部署与链路验调', '2026-02-11', 6, null, [['2026-10-23', 1.4]]);
    br = addBr('I-13', 2026, '2026-08-17', 68.4);
    addContract(br, '01', '仿真服务器采购', '2026-09-15', 65.2, null, [['2026-11-11', 19.56]]);

    br = addBr('I-02', 2026, '2026-01-07', 57.2);
    addContract(br, '01', '研发工具年度许可', '2026-01-22', 54.8, '2026-03-18', [['2026-03-18', 54.8]]);
    addBr('I-14', 2026, '2026-11-10', 8.4);

    br = addBr('I-03', 2026, '2026-03-03', 108, [['2026-09-14', 4.2]]);
    addContract(br, '01', '同步采集主机', '2026-03-26', 42.4, '2026-09-08', [
      ['2026-07-14', 25.44], ['2026-09-08', 16.96]
    ]);
    addContract(br, '02', '信号调理附件', '2026-04-09', 21, '2026-09-12', [['2026-08-19', 19.6]]);
    addContract(br, '03', '采样时钟与同步模块', '2026-03-26', 19.6, '2026-09-08', [
      ['2026-07-14', 11.76], ['2026-09-08', 7.84]
    ]);
    addContract(br, '04', '隔离采集卡及适配器', '2026-03-26', 12.4, '2026-09-08', [
      ['2026-07-14', 7.44], ['2026-09-08', 4.96]
    ]);
    addContract(br, '05', '备用通道校验探头', '2026-04-09', 2.8, '2026-09-12', []);
    br = addBr('I-04', 2026, '2026-04-18', 36.8);
    addContract(br, '01', '实验数据治理服务', '2026-05-13', 35.4, null, [
      ['2026-07-29', 10.62], ['2026-10-16', 14.16]
    ]);

    br = addBr('I-05', 2026, '2026-02-04', 103.6);
    addContract(br, '01', '控制板制板与贴装', '2026-02-25', 72.8, '2026-07-21', [
      ['2026-04-21', 36.4], ['2026-07-21', 36.4]
    ]);
    addContract(br, '02', '样机机壳与线束', '2026-03-09', 26.4, '2026-06-25', [['2026-06-25', 26.4]]);
    br = addBr('I-05', 2026, '2026-07-05', 78.5);
    addContract(br, '01', '工程样机小批量加工', '2026-08-06', 74.2, null, [['2026-10-21', 29.68]]);
    br = addBr('I-06', 2026, '2026-03-24', 56);
    addContract(br, '01', '功能安全技术评估', '2026-04-23', 53.4, null, [
      ['2026-06-19', 16.02], ['2026-09-24', 21.36]
    ]);

    br = addBr('I-07', 2026, '2026-02-10', 66.8);
    addContract(br, '01', '光学模组样件加工', '2026-03-10', 63.8, '2026-08-28', [
      ['2026-05-28', 31.9], ['2026-08-28', 31.9]
    ]);
    br = addBr('I-07', 2026, '2026-09-19', 15.8);
    addContract(br, '01', '耐温镜头样件', '2026-10-13', 15.2, null, []);
    br = addBr('I-08', 2026, '2026-05-16', 38.4);
    addContract(br, '01', '标定数据采集与验证', '2026-06-24', 36.8, null, [
      ['2026-08-13', 11.04], ['2026-11-19', 11.04]
    ]);

    br = addBr('I-09', 2026, '2026-01-21', 82.4);
    addContract(br, '01', '温湿度循环试验', '2026-02-13', 45.6, '2026-08-18', [
      ['2026-05-12', 18.24], ['2026-08-18', 27.36]
    ]);
    addContract(br, '02', '振动与冲击试验', '2026-02-26', 32.8, null, [['2026-09-17', 22.96]]);
    addBr('I-09', 2026, '2026-11-15', 19.6);
    br = addBr('I-10', 2026, '2026-04-13', 45.6, [['2026-10-28', 2.8]]);
    addContract(br, '01', '电磁兼容摸底与复测', '2026-05-11', 41.2, '2026-10-15', [
      ['2026-07-09', 16.48], ['2026-10-15', 20.6]
    ]);
    br = addBr('I-11', 2026, '2026-03-16', 95.2);
    addContract(br, '01', '测试台架设计与集成', '2026-04-14', 91.6, null, [
      ['2026-07-23', 27.48], ['2026-11-06', 36.64]
    ]);
    br = addBr('I-12', 2026, '2026-01-10', 22.4);
    addContract(br, '01', '实验室量测系统校准', '2026-01-30', 21.8, '2026-09-29', [
      ['2026-03-27', 8.72], ['2026-09-29', 13.08]
    ]);
    // Individually purchased lots within the original mock procurements. The
    // residual bundle retains its source contract ID and its own acceptance history.
    const purchaseLots = [
      ['I-01', '2026-01-14', '01', [['I-17', 28000], ['I-18', 12000], ['I-20', 22000], ['I-22', 15000], ['I-23', 18000], ['I-25', 48000], ['I-27', 19000], ['I-33', 26000], ['I-34', 59000], ['I-36', 24000], ['I-37', 38000], ['I-38', 66000], ['I-40', 34000], ['I-41', 22000], ['I-42', 53000]]],
      ['I-13', '2026-08-17', '01', [['I-19', 41000], ['I-21', 16000], ['I-24', 12000], ['I-26', 18000], ['I-35', 32000], ['I-43', 21000], ['I-44', 34000], ['I-51', 38000], ['I-55', 26000]]],
      ['I-02', '2026-01-07', '01', [['I-29', 29000], ['I-30', 12000], ['I-31', 16000], ['I-32', 19000], ['I-45', 37000], ['I-46', 24000], ['I-47', 28000], ['I-48', 18000], ['I-49', 21000], ['I-50', 34000], ['I-52', 26000], ['I-56', 14000]]],
      ['I-16', '2023-02-01', '01', [['I-28', 21000], ['I-39', 28000], ['I-54', 36000], ['I-22', 18000]]],
      ['I-14', '2026-11-10', '', [['I-47', 14000], ['I-53', 24000], ['I-58', 17000]]],
      ['I-11', '2026-03-16', '01', [['I-59', 36000], ['I-60', 24000], ['I-61', 18000], ['I-62', 58000], ['I-63', 17000], ['I-64', 23000], ['I-65', 31000], ['I-66', 12000], ['I-67', 19000], ['I-68', 44000], ['I-69', 32000], ['I-70', 14000], ['I-71', 16000], ['I-72', 58000], ['I-73', 34000], ['I-74', 29000]]],
      ['I-11', '2025-04-15', '01', [['I-65', 15000], ['I-68', 23000], ['I-69', 14000], ['I-74', 12000], ['I-75', 18000], ['I-76', 24000], ['I-85', 31000], ['I-87', 17000]]],
      ['I-12', '2026-01-10', '01', [['I-77', 9000], ['I-78', 13000], ['I-79', 17000], ['I-80', 11000], ['I-81', 14000], ['I-82', 21000], ['I-83', 8000], ['I-84', 14000], ['I-88', 6000]]],
      ['I-12', '2024-01-20', '01', [['I-77', 6000], ['I-78', 7000], ['I-80', 11000], ['I-83', 5000]]]
    ];
    const itemName = new Map(snapshot.items.map(item => [item.id, item.name]));
    const closePartial = new Set(['I-21', 'I-35']);
    for (const [ownerId, submissionDay, suffix, lots] of purchaseLots) {
      const original = snapshot.brs.find(row => row.itemId === ownerId && brSubmittedOn(row.id) === submissionDay);
      const contract = suffix ? snapshot.contracts.find(row => row.brId === original.id && row.id.endsWith('-' + suffix)) : null;
      const installmentRows = contract ? snapshot.acceptances.filter(row => row.contractId === contract.id) : [];
      const originalValue = contract?.amount;
      const installments = installmentRows.map(row => ({ date: row.date, amount: row.amount }));
      for (const [itemId, value] of lots) {
        const lotBr = addBr(itemId, original.year, submissionDay, value / 10000);
        original.amount -= value;
        if (!contract) continue;
        let throughDate = 0, previous = 0;
        const stages = installments.map((installment, index) => {
          throughDate += installment.amount;
          const accepted = Math.round(throughDate * value / originalValue);
          const portion = accepted - previous;
          previous = accepted;
          installmentRows[index].amount -= portion;
          return [installment.date, portion / 10000];
        });
        const closedAt = contract.closedAt || (closePartial.has(itemId) ? installments.at(-1)?.date : null);
        addContract(lotBr, '01', itemName.get(itemId), contract.signedAt, value / 10000, closedAt, stages);
        contract.amount -= value;
      }
    }
    // Earlier source records remain available independently of the UI's initial
    // four-year window. These closed phase authorisations have separate, dated
    // source releases for the unused portion after settlement. Contract closure itself releases nothing.
    const pilotTest = addBr('I-09', 2021, '2021-06-14', 14, [['2022-04-05', 1.6]]);
    addContract(pilotTest, '01', '先导样件环境耐久摸底试验', '2021-07-02', 12.4, '2022-03-24', [
      ['2021-09-16', 3.6], ['2021-12-08', 3.8], ['2022-03-24', 5]
    ]);
    const pilotCompute = addBr('I-01', 2022, '2022-03-10', 10, [['2022-10-27', 1.4]]);
    addContract(pilotCompute, '01', '前期仿真节点选型与基准测试', '2022-03-29', 8.6, '2022-10-20', [
      ['2022-06-14', 3.6], ['2022-10-20', 5]
    ]);
    // Represent weekly compute orders as separate sample BRs. The original yearly
    // funding, signed amounts and acceptance amounts on each posting date are conserved.
    const batchShares = [8, 4, 6, 8, 3, 5, 5, 10, 12, 4, 6, 9, 8, 4, 3, 5];
    for (const year of [2024, 2025]) {
      const original = snapshot.brs.find(row => row.itemId === 'I-01' && row.year === year);
      const contract = snapshot.contracts.find(row => row.brId === original.id);
      const receipts = snapshot.acceptances.filter(row => row.contractId === contract.id);
      const amounts = receipts.map(row => row.amount);
      const unsigned = original.amount - contract.amount;
      const unaccepted = contract.amount - amounts.reduce((total, value) => total + value, 0);
      const firstSubmission = Date.parse(brSubmittedOn(original.id) + 'T00:00:00Z');
      let priorShare = 0;
      for (let index = 0; index < batchShares.length; index++) {
        const through = priorShare + batchShares[index];
        const portion = total => Math.round(total * through / 100) - Math.round(total * priorShare / 100);
        const stages = amounts.map(portion);
        const signed = stages.reduce((total, value) => total + value, portion(unaccepted));
        const approved = signed + portion(unsigned);
        const title = '计算节点扩容 · 第' + (index + 1) + '批';
        if (index === 0) {
          original.amount = approved;
          contract.amount = signed;
          contract.title = title;
          receipts.forEach((row, i) => { row.amount = stages[i]; });
        } else {
          const date = offset => new Date(firstSubmission + (7 * index + offset) * 86400000).toISOString().slice(0, 10);
          const id = addBr(original.itemId, year, date(0), approved / 10000);
          addContract(id, '01', title, date(7), signed / 10000, contract.closedAt,
            receipts.map((row, i) => [row.date, stages[i] / 10000]));
        }
        priorShare = through;
      }
    }
    snapshot.rollingMonths = sampleRollingMonths(snapshot);
    return snapshot;
  }

  // Fixture-only monthly plans and source forecasts. The runtime reader never
  // invents a monthly budget or a forecast when Circle has not supplied it.
  function sampleRollingMonths(snapshot) {
    const shares = [4, 6, 7, 8, 8, 9, 9, 9, 10, 10, 11, 9];
    // Explicit expected additional acceptances, in yuan, for open November and December.
    const forecasts = {
      'I-01': [24000, 72000],
      'I-04': [26200, 80000],
      'I-05': [100000, 264000],
      'I-06': [40000, 120200],
      'I-07': [14000, 62000],
      'I-08': [47200, 100000],
      'I-09': [24000, 74400],
      'I-11': [26980, 108320],
      'I-13': [10630, 24801],
      'I-19': [943, 2201],
      'I-24': [276, 644],
      'I-26': [414, 966],
      'I-43': [483, 1127],
      'I-44': [782, 1825],
      'I-51': [874, 2040],
      'I-55': [598, 1396],
      'I-59': [2154, 8646],
      'I-60': [1436, 5764],
      'I-61': [1077, 4323],
      'I-62': [3470, 13930],
      'I-63': [1017, 4083],
      'I-64': [1376, 5524],
      'I-65': [1855, 7445],
      'I-66': [718, 2882],
      'I-67': [1137, 4563],
      'I-68': [2632, 10568],
      'I-69': [1914, 7686],
      'I-70': [838, 3362],
      'I-71': [957, 3843],
      'I-72': [3470, 13930],
      'I-73': [2034, 8166],
      'I-74': [1735, 6965]
    };
    const rows = [];
    for (const {itemId, year, amount} of snapshot.allocations) {
      const annualCents = toCents(amount);
      let cumulativeShare = 0, planned = 0;
      for (let month = 1; month <= 12; month++) {
        cumulativeShare += shares[month - 1];
        const throughMonth = Math.round(annualCents * cumulativeShare / 100);
        const budgetAmount = fromCents(throughMonth - planned);
        planned = throughMonth;
        const forecastRemaining = month >= 11 ? (forecasts[itemId]?.[month - 11] || 0) : 0;
        rows.push({ id: 'RP-' + year + '-' + month + '-' + itemId, itemId, year, month, budgetAmount, forecastRemaining });
      }
    }
    return rows;
  }

  function invalid(field, message) {
    throw new TypeError('Circle 快照校验失败，' + field + ' ' + message);
  }

  function requireText(value, field) {
    if (typeof value !== 'string' || !value.trim()) invalid(field, '应为非空字符串');
  }

  function isCalendarDay(value) {
    const parsed = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  // BR + submission date (YYYYMMDD) + a numeric suffix; preserve the full ID.
  function brSubmittedOn(id) {
    if (typeof id !== 'string') return null;
    const match = /^BR(\d{4})(\d{2})(\d{2})\d+$/.exec(id);
    if (!match || match[1] === '0000') return null;
    const day = match.slice(1, 4).join('-');
    return isCalendarDay(day) ? day : null;
  }

  function brCohortYear(br) {
    if (br.year != null) return br.year;
    const submitted = brSubmittedOn(br.id);
    return submitted ? Number(submitted.slice(0, 4)) : null;
  }

  // This is a cutoff index, not a source field. For an undated legacy number, a
  // signed contract or a confirmed release can prove it already existed. Otherwise
  // the complete source snapshot establishes its presence only on the snapshot date.
  function brHistoryDates(snapshot) {
    const dates = new Map(), undated = new Set();
    for (const br of snapshot.brs) {
      const submitted = brSubmittedOn(br.id);
      let knownBy = submitted || snapshot.asOf;
      if (!submitted) {
        undated.add(br.id);
        for (const release of br.releases || []) if (release.date < knownBy) knownBy = release.date;
      }
      dates.set(br.id, knownBy);
    }
    if (undated.size) {
      for (const contract of snapshot.contracts) {
        if (undated.has(contract.brId) && contract.signedAt < dates.get(contract.brId)) {
          dates.set(contract.brId, contract.signedAt);
        }
      }
    }
    return dates;
  }

  function requireDay(value, field) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(field, '应使用 YYYY-MM-DD');
    if (!isCalendarDay(value)) invalid(field, '不是有效日期');
  }

  // Interpret JSON numbers by their canonical decimal representation. Multiplying
  // a binary float by 100 would incorrectly reject values such as 1.1 or 0.29.
  function toCents(value, field = 'amount') {
    if (typeof value !== 'number' || !Number.isFinite(value)) invalid(field, '应为有限的人民币金额');
    const parts = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
    if (!parts) invalid(field, '应按元传入，最多保留两位小数');
    const cents = Number(parts[1] + parts[2] + (parts[3] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(cents)) invalid(field, '超出可精确表示的分值范围');
    return cents;
  }

  function addCents(left, right) {
    const sum = left + right;
    if (!Number.isSafeInteger(sum)) throw new RangeError('金额汇总超出可精确表示的分值范围');
    return sum;
  }

  function fromCents(cents) {
    const yuan = cents / 100;
    if (toCents(yuan) !== cents) throw new RangeError('汇总金额无法以元精确返回');
    return yuan;
  }

  function sumMoney(values) {
    let total = 0;
    for (const value of values) total = addCents(total, toCents(value));
    return fromCents(total);
  }

  function requireMoney(value, field) {
    const cents = toCents(value, field);
    if (cents < 0) invalid(field, '应为非负人民币金额');
    return cents;
  }

  function indexRows(rows, name) {
    if (!Array.isArray(rows)) invalid(name, '应为数组');
    const indexed = new Map();
    for (const row of rows) {
      requireText(row?.id, name + '.id');
      if (indexed.has(row.id)) invalid(name, '存在重复 ID ' + row.id);
      indexed.set(row.id, row);
    }
    return indexed;
  }

  function requireMember(index, value, field) {
    if (!index.has(value)) invalid(field, '引用了不存在的记录 ' + String(value));
  }

  function requireLink(index, value, field) {
    requireMember(index, value, field);
    return index.get(value);
  }

  // Preserve source order among siblings. parentId determines structure, while
  // groupId may be inherited or explicitly overridden at any project.
  function projectHierarchy(snapshot) {
    const byId = new Map(snapshot.projects.map(project => [project.id, project]));
    const roots = [];
    const children = new Map();
    for (const project of snapshot.projects) {
      if (project.parentId == null) {
        roots.push(project);
      } else {
        requireMember(byId, project.parentId, project.id + '.parentId');
        if (!children.has(project.parentId)) children.set(project.parentId, []);
        children.get(project.parentId).push(project);
      }
    }
    const groupIds = new Map();
    const ordered = [];
    const pending = roots.slice().reverse();
    while (pending.length) {
      const project = pending.pop();
      ordered.push(project);
      groupIds.set(project.id, project.groupId ?? groupIds.get(project.parentId) ?? null);
      const next = children.get(project.id) || [];
      for (let i = next.length - 1; i >= 0; i--) pending.push(next[i]);
    }
    if (ordered.length !== byId.size) {
      const affected = snapshot.projects.find(project => !groupIds.has(project.id));
      invalid(affected.id + '.parentId', '父子项目存在循环引用');
    }
    function pathOf(id) {
      const path = [];
      for (let project = byId.get(id); project; project = byId.get(project.parentId)) path.push(project);
      return path.reverse();
    }
    function subtreeOf(id) {
      if (!byId.has(id)) return [];
      const subtree = [], stack = [byId.get(id)];
      while (stack.length) {
        const project = stack.pop();
        subtree.push(project);
        const next = children.get(project.id) || [];
        for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
      }
      return subtree;
    }
    return {
      roots, ordered, pathOf, subtreeOf,
      childrenOf: id => (children.get(id) || []).slice(),
      parentOf: id => byId.get(byId.get(id)?.parentId) || null,
      groupIdOf: id => groupIds.get(id) ?? null
    };
  }

  // Business category is a tag on the budget item, independent of the project tree.
  // An empty string stands for items the source has not tagged.
  function categoryOf(item) {
    return (item?.category ?? '').trim();
  }
  // Declared order first, then first appearance, untagged last. Empty when nothing is tagged.
  function categoryList(snapshot) {
    const used = new Set(snapshot.items.map(categoryOf));
    const named = [...new Set([...(snapshot.categories ?? []).map(name => name.trim()), ...used])].filter(name => name && used.has(name));
    return named.length && used.has('') ? [...named, ''] : named;
  }

  function validateSnapshot(raw) {
    if (!raw || typeof raw !== 'object') invalid('snapshot', '应为对象');
    requireDay(raw.asOf, 'asOf');
    if (raw.currency !== 'CNY') invalid('currency', '应为 CNY');
    requireText(raw.department?.id, 'department.id');
    requireText(raw.department?.name, 'department.name');
    if (!Array.isArray(raw.years) || !raw.years.length) invalid('years', '需要至少一个报表年度');
    const reportYears = new Set(raw.years);
    if (reportYears.size !== raw.years.length) invalid('years', '存在重复年度');
    for (const year of reportYears) {
      if (!Number.isInteger(year) || year < 1 || year > 9999) invalid('years', '应使用整数年度');
    }
    if (!raw.years.some(year => year <= Number(raw.asOf.slice(0, 4)))) invalid('years', '缺少截止日期可查看的年度');

    const groups = indexRows(raw.groups ?? [], 'groups');
    const projects = indexRows(raw.projects, 'projects');
    const items = indexRows(raw.items, 'items');
    projectHierarchy(raw);
    for (const row of [...groups.values(), ...projects.values(), ...items.values()]) requireText(row.name, row.id + '.name');
    for (const row of projects.values()) {
      if (row.groupId != null) requireLink(groups, row.groupId, row.id + '.groupId');
      if (row.brLifetimeLimit != null) requireMoney(row.brLifetimeLimit, row.id + '.brLifetimeLimit');
    }
    if (raw.categories != null) {
      if (!Array.isArray(raw.categories)) invalid('categories', '应为分类名称数组');
      raw.categories.forEach(name => requireText(name, 'categories'));
    }
    for (const row of items.values()) {
      requireLink(projects, row.projectId, row.id + '.projectId');
      if (row.category != null && typeof row.category !== 'string') invalid(row.id + '.category', '应为分类名称');
      if (row.brLifetimeLimit != null) requireMoney(row.brLifetimeLimit, row.id + '.brLifetimeLimit');
    }

    const allocationYears = new Set();
    for (const row of indexRows(raw.allocations ?? [], 'allocations').values()) {
      requireLink(items, row.itemId, row.id + '.itemId');
      requireMember(reportYears, row.year, row.id + '.year');
      if (row.amount != null || row.year >= Number(raw.asOf.slice(0, 4))) requireMoney(row.amount, row.id + '.amount');
      const key = JSON.stringify([row.itemId, row.year]);
      if (allocationYears.has(key)) invalid(row.id, '同一预算条目和年度有多条额度记录');
      allocationYears.add(key);
    }

    const monthlyKeys = new Set();
    for (const row of indexRows(raw.rollingMonths ?? [], 'rollingMonths').values()) {
      requireLink(items, row.itemId, row.id + '.itemId');
      requireMember(reportYears, row.year, row.id + '.year');
      if (!Number.isInteger(row.month) || row.month < 1 || row.month > 12) invalid(row.id + '.month', '应为 1 到 12 的整数');
      if (row.budgetAmount != null) requireMoney(row.budgetAmount, row.id + '.budgetAmount');
      if (row.forecastRemaining != null) requireMoney(row.forecastRemaining, row.id + '.forecastRemaining');
      const key = JSON.stringify([row.itemId, row.year, row.month]);
      if (monthlyKeys.has(key)) invalid(row.id, '同一预算条目在同一年份和月份存在多条滚动记录');
      monthlyKeys.add(key);
    }

    const brs = indexRows(raw.brs, 'brs');
    for (const br of brs.values()) {
      requireLink(items, br.itemId, br.id + '.itemId');
      if (br.year != null) requireMember(reportYears, br.year, br.id + '.year');
      if (br.title != null && typeof br.title !== 'string') invalid(br.id + '.title', '历史备注应为字符串');
      const submitted = brSubmittedOn(br.id);
      const brCents = requireMoney(br.amount, br.id + '.amount');
      const releases = br.releases ?? [];
      if (!Array.isArray(releases)) invalid(br.id + '.releases', '应为数组');
      let totalReleased = 0;
      for (const release of releases) {
        requireDay(release?.date, br.id + '.releases.date');
        const releasedCents = requireMoney(release.amount, br.id + '.releases.amount');
        if (submitted && release.date < submitted) invalid(br.id, '释放日期早于 BR 提报日期');
        totalReleased = addCents(totalReleased, releasedCents);
      }
      if (totalReleased > brCents) invalid(br.id, '累计释放金额超过 BR 金额');
    }

    const contracts = indexRows(raw.contracts, 'contracts');
    for (const contract of contracts.values()) {
      const br = requireLink(brs, contract.brId, contract.id + '.brId');
      requireText(contract.title, contract.id + '.title');
      requireMoney(contract.amount, contract.id + '.amount');
      requireDay(contract.signedAt, contract.id + '.signedAt');
      const submitted = brSubmittedOn(br.id);
      if (submitted && contract.signedAt < submitted) invalid(contract.id, '签约日期早于 BR 提报日期');
      if (contract.closedAt != null) {
        requireDay(contract.closedAt, contract.id + '.closedAt');
        if (contract.closedAt < contract.signedAt) invalid(contract.id, '关闭日期早于签约日期');
      }
    }
    for (const event of indexRows(raw.acceptances, 'acceptances').values()) {
      const contract = requireLink(contracts, event.contractId, event.id + '.contractId');
      requireDay(event.date, event.id + '.date');
      requireMoney(event.amount, event.id + '.amount');
      if (event.date < contract.signedAt || (contract.closedAt && event.date > contract.closedAt)) {
        invalid(event.id, '验收日期超出合同签约至关闭区间');
      }
      if (event.date <= raw.asOf) requireMember(reportYears, Number(event.date.slice(0, 4)), event.id + '.date 年度');
    }
  }

  function effectiveCutoff(snapshot, cutoff) {
    if (cutoff != null) requireDay(cutoff, 'cutoff');
    return cutoff && cutoff < snapshot.asOf ? cutoff : snapshot.asOf;
  }

  // A source read can include scheduled changes. Only completed events enter a snapshot.
  function asOfSnapshot(raw, requestedCutoff) {
    const asOf = effectiveCutoff(raw, requestedCutoff);
    const historyDates = brHistoryDates(raw);
    const brs = raw.brs.filter(row => historyDates.get(row.id) <= asOf).map(row => {
      const year = brCohortYear(row);
      return { ...row, ...(year == null ? {} : { year }), releases: (row.releases || []).filter(release => release.date <= asOf) };
    });
    const brIds = new Set(brs.map(row => row.id));
    const contracts = raw.contracts.filter(row => brIds.has(row.brId) && row.signedAt <= asOf).map(row => ({
      ...row, closedAt: row.closedAt && row.closedAt <= asOf ? row.closedAt : null
    }));
    const contractIds = new Set(contracts.map(row => row.id));
    const acceptances = raw.acceptances.filter(row => contractIds.has(row.contractId) && row.date <= asOf);
    const allocations = (raw.allocations ?? []).filter(row => row.year <= Number(asOf.slice(0, 4)) && row.amount != null);
    const visibleYears = raw.years.filter(year => year <= Number(asOf.slice(0, 4)));
    const rollingMonths = (raw.rollingMonths || []).filter(row => visibleYears.includes(row.year)).map(row =>
      asOf === raw.asOf ? row : { ...row, forecastRemaining: null }
    );
    return { ...raw, asOf, groups: raw.groups ?? [], years: visibleYears, allocations, brs, contracts, acceptances, rollingMonths };
  }

  // Inject a function returning the snapshot schema above to connect a read-only source.
  // Pass a date-only ISO cutoff to inspect an earlier date; the source's asOf is the upper bound.
  function createCircleAdapter(readSnapshot, name = 'Circle') {
    if (typeof readSnapshot !== 'function') throw new TypeError('需要提供 Circle 快照读取函数');
    const source = Object.freeze({ kind: 'circle', name, readOnly: true });
    return Object.freeze({
      source,
      async fetchSnapshot(options = {}) {
        const raw = await readSnapshot();
        validateSnapshot(raw);
        return asOfSnapshot(raw, options.cutoff);
      }
    });
  }

  // Work from leaves to roots. A full, independently funded subtree contributes
  // only its shared ceiling; its children's amounts do not get added again.
  function lifetimeLimit(snapshot, hierarchy, requestedItems, selectedProjects, scope) {
    const directItems = new Map();
    for (const item of snapshot.items) {
      if (!directItems.has(item.projectId)) directItems.set(item.projectId, []);
      directItems.get(item.projectId).push(item);
    }
    const results = new Map();
    for (let index = hierarchy.ordered.length - 1; index >= 0; index--) {
      const project = hierarchy.ordered[index];
      const allowed = !selectedProjects || selectedProjects.has(project.id);
      const items = directItems.get(project.id) || [];
      const selected = allowed ? items.filter(item => !requestedItems || requestedItems.has(item.id)) : [];
      const children = hierarchy.childrenOf(project.id).map(child => results.get(child.id));
      const empty = items.length === 0 && children.length === 0;
      const emptySelected = empty && allowed && scope !== 'items' && (!requestedItems || selectedProjects !== null);
      const complete = allowed && selected.length === items.length && children.every(child => child.complete) &&
        (!empty || emptySelected);
      let limit;
      if (scope !== 'items' && complete && project.brLifetimeLimit != null) {
        limit = toCents(project.brLifetimeLimit);
      } else if (emptySelected || selected.some(item => item.brLifetimeLimit == null) || children.some(child => child.limit === null)) {
        limit = null;
      } else {
        limit = 0;
        for (const item of selected) limit = addCents(limit, toCents(item.brLifetimeLimit));
        for (const child of children) limit = addCents(limit, child.limit);
      }
      results.set(project.id, { complete, limit });
    }
    let total = 0;
    for (const root of hierarchy.roots) {
      const { limit } = results.get(root.id);
      if (limit === null) return null;
      total = addCents(total, limit);
    }
    return total;
  }

  function resolveScope(snapshot, options) {
    const selectedItems = options.itemIds == null ? null : new Set(options.itemIds);
    const hierarchy = projectHierarchy(snapshot);
    let selectedProjects = null;
    if (options.projectIds != null) {
      selectedProjects = new Set(options.projectIds);
      if (options.projectScope !== 'exact') {
        // Preorder makes each selected ancestor include all subsequent descendants.
        for (const project of hierarchy.ordered) {
          if (selectedProjects.has(project.parentId)) selectedProjects.add(project.id);
        }
      }
    }
    const includedItems = new Set(snapshot.items.filter(item =>
      (!selectedItems || selectedItems.has(item.id)) && (!selectedProjects || selectedProjects.has(item.projectId))
    ).map(item => item.id));
    return { hierarchy, selectedItems, selectedProjects, includedItems };
  }

  // Annual execution follows acceptance dates. BR control uses full project history
  // through cutoff, independent of the selected reporting year. br.year is lineage.
  function summarize(snapshot, options = {}) {
    const { year } = options;
    const cutoff = effectiveCutoff(snapshot, options.cutoff);
    const selectedYear = Number(year || cutoff.slice(0, 4));
    const historical = selectedYear < Number(snapshot.asOf.slice(0, 4));
    const { hierarchy, selectedItems, selectedProjects, includedItems } = resolveScope(snapshot, options);
    const includesItem = id => includedItems.has(id);
    const summary = {
      budget: 0, brAmount: 0, brCount: 0, released: 0, occupied: 0, available: 0,
      contractAmount: 0, contractCount: 0, accepted: 0, acceptedCount: 0, acceptedOnBudget: 0,
      lifeBrLimit: 0, lifeBrAmount: 0, lifeBrCount: 0, lifeReleased: 0, lifeCommitted: 0, lifeAvailable: null,
      monthly: Array(12).fill(0), byYear: {}
    };
    summary.lifeBrLimit = lifetimeLimit(snapshot, hierarchy, selectedItems, selectedProjects, options.scope);
    for (const row of historical ? [] : snapshot.allocations ?? []) {
      if (row.year === selectedYear && row.year <= Number(cutoff.slice(0, 4)) && includesItem(row.itemId)) {
        summary.budget = addCents(summary.budget, toCents(row.amount));
      }
    }
    const eligibleBrs = new Map();
    const historyDates = brHistoryDates(snapshot);
    for (const br of snapshot.brs) {
      if (!includesItem(br.itemId) || historyDates.get(br.id) > cutoff) continue;
      const cohort = brCohortYear(br);
      eligibleBrs.set(br.id, cohort);
      const amount = toCents(br.amount);
      let released = 0;
      for (const release of br.releases || []) {
        if (release.date <= cutoff) released = addCents(released, toCents(release.amount));
      }
      summary.lifeBrAmount = addCents(summary.lifeBrAmount, amount);
      summary.lifeReleased = addCents(summary.lifeReleased, released);
      summary.lifeBrCount += 1;
      if (cohort === selectedYear) {
        summary.brAmount = addCents(summary.brAmount, amount);
        summary.released = addCents(summary.released, released);
        summary.brCount += 1;
      }
    }
    summary.occupied = addCents(summary.brAmount, -summary.released);
    summary.lifeCommitted = addCents(summary.lifeBrAmount, -summary.lifeReleased);
    if (summary.lifeBrLimit !== null) summary.lifeAvailable = addCents(summary.lifeBrLimit, -summary.lifeCommitted);

    const contractBudgets = new Map();
    for (const contract of snapshot.contracts) {
      if (!eligibleBrs.has(contract.brId) || contract.signedAt > cutoff) continue;
      const cohort = eligibleBrs.get(contract.brId);
      contractBudgets.set(contract.id, cohort);
      if (cohort === selectedYear) {
        summary.contractAmount = addCents(summary.contractAmount, toCents(contract.amount));
        summary.contractCount += 1;
      }
    }
    for (const event of snapshot.acceptances) {
      const budgetYear = contractBudgets.get(event.contractId);
      if (budgetYear === undefined || event.date > cutoff) continue;
      const acceptanceYear = Number(event.date.slice(0, 4));
      const cents = toCents(event.amount);
      if (budgetYear === selectedYear) {
        summary.acceptedOnBudget = addCents(summary.acceptedOnBudget, cents);
        summary.byYear[acceptanceYear] = addCents(summary.byYear[acceptanceYear] || 0, cents);
      }
      if (acceptanceYear === selectedYear) {
        summary.accepted = addCents(summary.accepted, cents);
        summary.acceptedCount += 1;
        const monthIndex = Number(event.date.slice(5, 7)) - 1;
        summary.monthly[monthIndex] = addCents(summary.monthly[monthIndex], cents);
      }
    }
    if (historical) summary.budget = null;
    summary.available = historical ? null : addCents(summary.budget, -summary.accepted);
    summary.annualRate = summary.budget > 0 ? summary.accepted / summary.budget : null;
    summary.lifeBrRate = summary.lifeBrLimit > 0 ? summary.lifeCommitted / summary.lifeBrLimit : null;
    for (const field of ['budget', 'brAmount', 'released', 'occupied', 'available', 'contractAmount', 'accepted',
      'acceptedOnBudget', 'lifeBrLimit', 'lifeBrAmount', 'lifeReleased', 'lifeCommitted', 'lifeAvailable']) {
      if (summary[field] !== null) summary[field] = fromCents(summary[field]);
    }
    summary.annualBudget = summary.budget;
    summary.annualAccepted = summary.accepted;
    summary.annualRemaining = summary.available;
    summary.monthly = summary.monthly.map(fromCents);
    for (const year of Object.keys(summary.byYear)) summary.byYear[year] = fromCents(summary.byYear[year]);
    return summary;
  }

  // Row amounts are in yuan. Missing coverage in any selected item makes its
  // budget/forecast column unknown independently; recorded acceptances stay known.
  function rollingYear(snapshot, options = {}) {
    const cutoff = effectiveCutoff(snapshot, options.cutoff);
    const year = Number(options.year || cutoff.slice(0, 4));
    const historical = year < Number(snapshot.asOf.slice(0, 4));
    const { includedItems } = resolveScope(snapshot, options);
    const bins = Array.from({length: 12}, (_, index) => ({
      month: index + 1, budget: 0, actual: 0, forecast: 0, budgetCount: 0, forecastCount: 0
    }));
    for (const row of historical ? [] : snapshot.rollingMonths ?? []) {
      if (row.year !== year || !includedItems.has(row.itemId)) continue;
      const bin = bins[row.month - 1];
      if (row.budgetAmount != null) {
        bin.budget = addCents(bin.budget, toCents(row.budgetAmount));
        bin.budgetCount++;
      }
      if (cutoff === snapshot.asOf && row.forecastRemaining != null) {
        bin.forecast = addCents(bin.forecast, toCents(row.forecastRemaining));
        bin.forecastCount++;
      }
    }
    const historyDates = brHistoryDates(snapshot);
    const approved = new Set(snapshot.brs.filter(br => historyDates.get(br.id) <= cutoff && includedItems.has(br.itemId)).map(br => br.id));
    const signed = new Set(snapshot.contracts.filter(contract => contract.signedAt <= cutoff && approved.has(contract.brId)).map(contract => contract.id));
    for (const event of snapshot.acceptances) {
      if (event.date > cutoff || Number(event.date.slice(0, 4)) !== year || !signed.has(event.contractId)) continue;
      const bin = bins[Number(event.date.slice(5, 7)) - 1];
      bin.actual = addCents(bin.actual, toCents(event.amount));
    }
    return bins.map(bin => {
      if (historical) return { month:bin.month, budget:null, actual:fromCents(bin.actual), forecast:null, expected:null };
      const forecastKnown = bin.forecastCount === includedItems.size;
      return { month: bin.month, budget: bin.budgetCount === includedItems.size ? fromCents(bin.budget) : null,
        actual: fromCents(bin.actual), forecast: forecastKnown ? fromCents(bin.forecast) : null,
        expected: forecastKnown ? fromCents(addCents(bin.actual, bin.forecast)) : null };
    });
  }

  // Full-year outlook per item for the snapshot's own year: recorded acceptances
  // plus the source forecast for the open and later months. An item with any of
  // those months missing is null, so a scope containing it stays unknown too.
  // Amounts are cents. Other years have no outlook.
  function yearOutlook(snapshot, year) {
    const asOfYear = Number(snapshot.asOf.slice(0, 4)), openMonth = Number(snapshot.asOf.slice(5, 7));
    const outlook = new Map();
    if (Number(year) !== asOfYear) return outlook;
    const plans = new Map();
    for (const row of snapshot.rollingMonths ?? []) {
      if (row.year !== asOfYear || row.month < openMonth || row.forecastRemaining == null) continue;
      const plan = plans.get(row.itemId) || { count: 0, cents: 0 };
      plan.count++;
      plan.cents = addCents(plan.cents, toCents(row.forecastRemaining));
      plans.set(row.itemId, plan);
    }
    for (const item of snapshot.items) {
      const plan = plans.get(item.id);
      outlook.set(item.id, plan?.count === 13 - openMonth ? plan.cents : null);
    }
    const brItems = new Map(snapshot.brs.map(br => [br.id, br.itemId]));
    const contractItems = new Map(snapshot.contracts.map(contract => [contract.id, brItems.get(contract.brId)]));
    for (const event of snapshot.acceptances) {
      if (event.date > snapshot.asOf || Number(event.date.slice(0, 4)) !== asOfYear) continue;
      const itemId = contractItems.get(event.contractId);
      if (outlook.get(itemId) != null) outlook.set(itemId, addCents(outlook.get(itemId), toCents(event.amount)));
    }
    return outlook;
  }

  // What a signed BR still holds after everything its contracts have used or can
  // still use: net commitment - accepted - outstanding on open contracts. This is
  // a statement of fact, not a release. BRs without a contract are not included.
  function brIdleBalances(snapshot) {
    const accepted = new Map(), contracts = new Map(), balances = new Map();
    for (const event of snapshot.acceptances) {
      if (event.date <= snapshot.asOf) accepted.set(event.contractId, addCents(accepted.get(event.contractId) || 0, toCents(event.amount)));
    }
    for (const contract of snapshot.contracts) {
      if (contract.signedAt > snapshot.asOf) continue;
      const received = accepted.get(contract.id) || 0;
      const closed = contract.closedAt && contract.closedAt <= snapshot.asOf;
      const used = closed ? received : Math.max(received, toCents(contract.amount));
      contracts.set(contract.brId, addCents(contracts.get(contract.brId) || 0, used));
    }
    for (const br of snapshot.brs) {
      if (!contracts.has(br.id)) continue;
      let balance = addCents(toCents(br.amount), -contracts.get(br.id));
      for (const release of br.releases || []) if (release.date <= snapshot.asOf) balance = addCents(balance, -toCents(release.amount));
      balances.set(br.id, fromCents(Math.max(0, balance)));
    }
    return balances;
  }

  // Presentation of the annual forecast as of a business month. Closed months
  // contribute actual acceptances, the open month contributes actual + remaining
  // forecast, and later months contribute only their source forecast.
  function monthlyReport(rows, year, asOf) {
    const reportYear = Number(year);
    if (!Number.isInteger(reportYear) || reportYear < 1 || reportYear > 9999) invalid('year', '应为报表年度');
    const day = typeof asOf === 'string' && /^\d{4}-\d{2}$/.test(asOf) ? asOf + '-01' : asOf;
    requireDay(day, 'asOf');
    const asOfYear = Number(day.slice(0, 4));
    const currentMonth = asOfYear * 12 + Number(day.slice(5, 7));
    const byMonth = new Map();
    for (const row of rows) {
      if (!Number.isInteger(row.month) || row.month < 1 || row.month > 12) invalid('month', '应为 1 到 12 的整数');
      if (byMonth.has(row.month)) invalid('month', '月份重复');
      byMonth.set(row.month, row);
    }
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1, code = reportYear * 12 + month;
      const row = byMonth.get(month);
      const actual = row?.actual ?? null, forecast = row?.forecast ?? null;
      if (code < currentMonth) return { month, period: 'past', actual, forecast: null, expected: null };
      if (code > currentMonth) return { month, period: 'future', actual: null, forecast: null, expected: forecast };
      const expected = actual == null || forecast == null ? null : sumMoney([actual, forecast]);
      return { month, period: 'current', actual, forecast, expected };
    });
    const contributions = months.map(row => row.period === 'past' ? row.actual : row.expected);
    const total = contributions.some(value => value == null) ? null : sumMoney(contributions);
    return { months, total, historical: reportYear < asOfYear };
  }

  const sampleSource = Object.freeze({ kind: 'mock', name: 'Circle 模拟接口', readOnly: true });
  const sample = createCircleAdapter(buildSample, sampleSource.name);
  window.BudgetData = Object.freeze({ categoryOf, categoryList,
    source: sampleSource, fetchSnapshot: sample.fetchSnapshot, createCircleAdapter, brSubmittedOn, brHistoryDates, summarize, sumMoney, projectHierarchy, rollingYear, monthlyReport, yearOutlook, brIdleBalances
  });
  if (typeof document !== 'undefined') document.dispatchEvent(new Event('budget-reader-ready'));
})();
