/*
 * Mlash 浏览器演示桥 (demo bridge)
 * ------------------------------------------------------------
 * 让 Mlash 的真实前端（src/ 里那套 React 页面）能在一个普通浏览器里跑起来：
 *   - window.__TAURI_INTERNALS__：模拟 Tauri IPC，回答 get_settings / get_core_status ...
 *   - window.fetch：拦截发往 mihomo 控制器（127.0.0.1:19090）的请求，回合成数据
 *   - window.WebSocket：模拟 /traffic /memory /connections /logs 四个推送流
 *
 * 所有数据都是为演示手写的合成内容：节点、订阅、域名、IP 均为示例，
 * 不含任何真实凭据、真实订阅地址或真实节点出口。
 * 只在站点演示页里被注入，不参与真实 App 的运行。
 */
(function () {
  "use strict";

  var secret = "demo-secret";
  var now = function () { return Date.now(); };
  var iso = function (offsetMs) { return new Date(now() - (offsetMs || 0)).toISOString(); };

  // ------------------------------------------------------------------ state
  var state = {
    running: true,
    settings: {
      settingsVersion: 2,
      mixedPort: 7890,
      controllerAddr: "127.0.0.1:19090",
      controllerSecret: secret,
      dnsPort: 1053,
      activeProfileId: "demo-profile",
      theme: "system",
      accent: "mist",
      uiMode: "full",
      menubarDisplay: "full",
      systemProxy: {
        enabled: true,
        bypass: ["127.0.0.1", "::1", "localhost", "*.local", "192.168.0.0/16"],
        guard: true,
        guardIntervalSecs: 10
      },
      tun: {
        enabled: true,
        stack: "mixed",
        device: null,
        autoRoute: null,
        strictRoute: null,
        autoDetectInterface: null,
        dnsHijack: null,
        mtu: null,
        routeExcludeAddress: []
      },
      subscriptionAutoRefresh: false,
      subscriptionDefaultIntervalMinutes: 1440,
      httpPort: 0,
      socksPort: 0,
      autoDelayTest: true,
      autoDelayTestIntervalSecs: 300
    },
    configs: {
      port: 0,
      "socks-port": 0,
      "mixed-port": 7890,
      "allow-lan": false,
      mode: "rule",
      "log-level": "info",
      ipv6: false,
      tun: { enable: true, stack: "mixed" }
    }
  };

  // ------------------------------------------------------------------ 节点
  var NODES = [
    {
      name: "🇭🇰 香港 01",
      alive: true,
      delay: 42,
      history: [
        { time: iso(3000), delay: 42 },
        { time: iso(60000), delay: 45 },
        { time: iso(120000), delay: 39 }
      ]
    },
    {
      name: "🇭🇰 香港 02",
      alive: true,
      delay: 58,
      history: [
        { time: iso(3000), delay: 58 },
        { time: iso(60000), delay: 55 },
        { time: iso(120000), delay: 61 }
      ]
    },
    {
      name: "🇸🇬 新加坡 01",
      alive: true,
      delay: 88,
      history: [
        { time: iso(3000), delay: 88 },
        { time: iso(60000), delay: 91 },
        { time: iso(120000), delay: 84 }
      ]
    },
    {
      name: "🇯🇵 东京 01",
      alive: true,
      delay: 61,
      history: [
        { time: iso(3000), delay: 61 },
        { time: iso(60000), delay: 63 },
        { time: iso(120000), delay: 59 }
      ]
    },
    {
      name: "🇺🇸 洛杉矶 01",
      alive: true,
      delay: 186,
      history: [
        { time: iso(3000), delay: 186 },
        { time: iso(60000), delay: 179 },
        { time: iso(120000), delay: 192 }
      ]
    },
    {
      name: "🇬🇧 伦敦 01",
      alive: true,
      delay: 214,
      history: [
        { time: iso(3000), delay: 214 },
        { time: iso(60000), delay: 208 },
        { time: iso(120000), delay: 221 }
      ]
    },
    {
      name: "🇩🇪 法兰克福 01",
      alive: true,
      delay: 243,
      history: [
        { time: iso(3000), delay: 243 },
        { time: iso(60000), delay: 251 },
        { time: iso(120000), delay: 238 }
      ]
    },
    {
      name: "🇹🇼 台北 01",
      alive: true,
      delay: 55,
      history: [
        { time: iso(3000), delay: 55 },
        { time: iso(60000), delay: 52 },
        { time: iso(120000), delay: 57 }
      ]
    }
  ];

  var NODE_NAMES = NODES.map(function (n) { return n.name; });
  var ALL_NODE_NAMES = ["♻️ 自动选择"].concat(NODE_NAMES);

  var GROUPS = {
    "🚀 节点选择": {
      type: "Selector",
      now: "🇭🇰 香港 01",
      all: ["♻️ 自动选择", "🇭🇰 香港 01", "🇸🇬 新加坡 01", "🇯🇵 东京 01", "🇺🇸 洛杉矶 01", "DIRECT"]
    },
    "♻️ 自动选择": {
      type: "URLTest",
      now: "🇭🇰 香港 01",
      all: NODE_NAMES
    },
    "🤖 AI 服务": {
      type: "Selector",
      now: "🇺🇸 洛杉矶 01",
      all: ["🇺🇸 洛杉矶 01", "🇸🇬 新加坡 01", "🇯🇵 东京 01", "🚀 节点选择"]
    },
    "🎬 流媒体": {
      type: "Selector",
      now: "🇸🇬 新加坡 01",
      all: ["🇸🇬 新加坡 01", "🇭🇰 香港 01", "🚀 节点选择"]
    },
    "🐟 漏网之鱼": {
      type: "Selector",
      now: "🚀 节点选择",
      all: ["🚀 节点选择", "♻️ 自动选择", "DIRECT"]
    }
  };

  function buildProxies() {
    var out = {};
    out.DIRECT = { name: "DIRECT", type: "Direct", alive: true, udp: true };
    out.REJECT = { name: "REJECT", type: "Reject", alive: true };
    NODES.forEach(function (n) {
      out[n.name] = {
        name: n.name,
        type: "Shadowsocks",
        alive: n.alive,
        udp: true,
        history: n.history
      };
    });
    Object.keys(GROUPS).forEach(function (name) {
      var g = GROUPS[name];
      var item = {
        name: name,
        type: g.type,
        alive: true,
        now: g.now,
        all: g.all.slice()
      };
      if (g.type === "URLTest") {
        item.history = [
          { time: iso(3000), delay: 44 },
          { time: iso(60000), delay: 41 }
        ];
      }
      out[name] = item;
    });
    return out;
  }

  // 订阅提供者（合成的示例机场）
  function provider() {
    return {
      "示例订阅 · 演示": {
        name: "示例订阅 · 演示",
        type: "Proxy",
        vehicleType: "HTTP",
        behavior: "classical",
        format: "yaml",
        updatedAt: iso(3600 * 1000 * 5),
        proxies: NODES.map(function (n) {
          return {
            name: n.name,
            type: "Shadowsocks",
            alive: n.alive,
            udp: true,
            history: n.history
          };
        }),
        subscriptionInfo: {
          Upload: 1.2 * 1024 * 1024 * 1024,
          Download: 7.8 * 1024 * 1024 * 1024,
          Total: 200 * 1024 * 1024 * 1024,
          Expire: Math.floor((now() + 93 * 86400 * 1000) / 1000)
        }
      }
    };
  }

  // ------------------------------------------------------------------ 规则
  var RULES = [
    ["DomainSuffix", "local", "DIRECT"],
    ["DomainSuffix", "cn", "DIRECT"],
    ["DomainKeyword", "google", "🚀 节点选择"],
    ["DomainSuffix", "googleapis.com", "🚀 节点选择"],
    ["DomainSuffix", "github.com", "🚀 节点选择"],
    ["DomainSuffix", "githubusercontent.com", "🚀 节点选择"],
    ["DomainSuffix", "npmjs.org", "🚀 节点选择"],
    ["DomainSuffix", "jsdelivr.net", "🚀 节点选择"],
    ["DomainSuffix", "openai.com", "🤖 AI 服务"],
    ["DomainSuffix", "anthropic.com", "🤖 AI 服务"],
    ["DomainSuffix", "claude.ai", "🤖 AI 服务"],
    ["DomainSuffix", "netflix.com", "🎬 流媒体"],
    ["DomainSuffix", "youtube.com", "🎬 流媒体"],
    ["DomainSuffix", "ytimg.com", "🎬 流媒体"],
    ["DomainSuffix", "bilibili.com", "DIRECT"],
    ["DomainSuffix", "taobao.com", "DIRECT"],
    ["DomainSuffix", "qq.com", "DIRECT"],
    ["DomainSuffix", "zhihu.com", "DIRECT"],
    ["IPCIDR", "192.168.0.0/16", "DIRECT"],
    ["IPCIDR", "10.0.0.0/8", "DIRECT"],
    ["IPCIDR", "172.16.0.0/12", "DIRECT"],
    ["IPCIDR", "127.0.0.0/8", "DIRECT"],
    ["GeoIP", "LAN", "DIRECT"],
    ["GeoIP", "CN", "DIRECT"],
    ["RuleSet", "广告拦截", "REJECT"],
    ["RuleSet", "隐私追踪", "REJECT"],
    ["Match", "", "🐟 漏网之鱼"]
  ];

  function buildRules() {
    return RULES.map(function (r, i) {
      return { type: r[0], payload: r[1], proxy: r[2], size: i + 1 };
    });
  }

  function ruleProviders() {
    return {
      "广告拦截": {
        name: "广告拦截",
        type: "Rule",
        vehicleType: "HTTP",
        behavior: "domain",
        format: "yaml",
        ruleCount: 42310,
        updatedAt: iso(3600 * 1000 * 5)
      },
      "隐私追踪": {
        name: "隐私追踪",
        type: "Rule",
        vehicleType: "HTTP",
        behavior: "domain",
        format: "yaml",
        ruleCount: 12890,
        updatedAt: iso(3600 * 1000 * 5)
      }
    };
  }

  // ------------------------------------------------------------------ 连接
  var connSeed = [
    ["c-01", "www.google.com", "🌍 网页", "Google Chrome", "🚀 节点选择", "🇭🇰 香港 01", "Match", ""],
    ["c-02", "api.github.com", "💻 开发", "Cursor", "🚀 节点选择", "🇭🇰 香港 01", "DomainSuffix", "github.com"],
    ["c-03", "codeload.github.com", "💻 开发", "Terminal", "🚀 节点选择", "🇭🇰 香港 01", "DomainSuffix", "github.com"],
    ["c-04", "api.openai.com", "🤖 AI", "Cursor", "🤖 AI 服务", "🇺🇸 洛杉矶 01", "DomainSuffix", "openai.com"],
    ["c-05", "api.anthropic.com", "🤖 AI", "Cursor", "🤖 AI 服务", "🇺🇸 洛杉矶 01", "DomainSuffix", "anthropic.com"],
    ["c-06", "www.youtube.com", "🎬 影音", "Google Chrome", "🎬 流媒体", "🇸🇬 新加坡 01", "DomainSuffix", "youtube.com"],
    ["c-07", "i.ytimg.com", "🎬 影音", "Google Chrome", "🎬 流媒体", "🇸🇬 新加坡 01", "DomainSuffix", "ytimg.com"],
    ["c-08", "cdn.jsdelivr.net", "🌍 网页", "Google Chrome", "🚀 节点选择", "🇭🇰 香港 01", "DomainSuffix", "jsdelivr.net"],
    ["c-09", "registry.npmjs.org", "💻 开发", "Terminal", "🚀 节点选择", "🇭🇰 香港 01", "DomainSuffix", "npmjs.org"],
    ["c-10", "www.bilibili.com", "🎬 影音", "Google Chrome", "DIRECT", "DIRECT", "DomainSuffix", "bilibili.com"],
    ["c-11", "www.taobao.com", "🛍 购物", "Arc", "DIRECT", "DIRECT", "DomainSuffix", "taobao.com"],
    ["c-12", "www.zhihu.com", "📰 资讯", "Arc", "DIRECT", "DIRECT", "DomainSuffix", "zhihu.com"],
    ["c-13", "chat.openai.com", "🤖 AI", "Google Chrome", "🤖 AI 服务", "🇺🇸 洛杉矶 01", "DomainSuffix", "openai.com"],
    ["c-14", "update.googleapis.com", "🌍 网页", "Google Chrome", "🚀 节点选择", "🇭🇰 香港 01", "DomainKeyword", "google"]
  ];

  var connTraffic = {};
  connSeed.forEach(function (c, i) {
    connTraffic[c[0]] = {
      upload: 8000 + i * 3100,
      download: 60000 + i * 42000,
      age: 20000 + i * 7000
    };
  });

  function buildConnections() {
    return connSeed.map(function (c, i) {
      var host = c[1];
      var proc = c[3];
      var t = connTraffic[c[0]];
      return {
        id: c[0],
        metadata: {
          network: i % 3 === 0 ? "udp" : "tcp",
          type: "HTTP Connect",
          sourceIP: "192.168.1.23",
          destinationIP: "203.0.113." + (20 + i),
          sourcePort: String(51200 + i * 13),
          destinationPort: i % 3 === 0 ? "443" : "443",
          host: host,
          sniffHost: host,
          dnsMode: "fake-ip",
          process: proc,
          processPath: "/Applications/" + proc + ".app/Contents/MacOS/" + proc,
          remoteDestination: host + ":443"
        },
        upload: t.upload,
        download: t.download,
        start: iso(t.age),
        chains: [c[4], c[5]],
        rule: c[6],
        rulePayload: c[7]
      };
    });
  }

  function connectionsSnapshot() {
    var dl = 0;
    var ul = 0;
    Object.keys(connTraffic).forEach(function (id) {
      dl += connTraffic[id].download;
      ul += connTraffic[id].upload;
    });
    return {
      downloadTotal: 184 * 1024 * 1024 + dl,
      uploadTotal: 12 * 1024 * 1024 + ul,
      connections: buildConnections(),
      memory: 48 * 1024 * 1024
    };
  }

  // ------------------------------------------------------------------ 数值流
  var traffic = { up: 24000, down: 420000 };
  var memoryBytes = 48 * 1024 * 1024;

  function stepTraffic() {
    var jitter = function (v, range, min) {
      return Math.max(min, Math.round(v + (Math.random() - 0.5) * range));
    };
    traffic.up = jitter(traffic.up, 18000, 4000);
    traffic.down = jitter(traffic.down, 380000, 60000);
    // 偶尔来一波下载高峰，让图表有起伏
    if (Math.random() < 0.06) traffic.down = Math.min(2200000, traffic.down * 2.4);
    memoryBytes = jitter(memoryBytes, 900 * 1024, 30 * 1024 * 1024);
    Object.keys(connTraffic).forEach(function (id) {
      var t = connTraffic[id];
      t.upload += Math.round(Math.random() * 2600);
      t.download += Math.round(Math.random() * 48000);
      t.age += 1000;
    });
  }

  var LOG_POOL = [
    ["info", "[TCP] 192.168.1.23:51244 --> www.google.com:443 match DomainKeyword(google) using 🚀 节点选择"],
    ["info", "[TCP] 192.168.1.23:51245 --> api.github.com:443 match DomainSuffix(github.com) using 🚀 节点选择"],
    ["info", "[UDP] 192.168.1.23:51246 --> 203.0.113.7:443 match Match using 🐟 漏网之鱼"],
    ["info", "[DNS] lookup api.anthropic.com -> 198.51.100.24 (fake-ip 198.18.0.24)"],
    ["info", "[TCP] 192.168.1.23:51247 --> www.bilibili.com:443 match DomainSuffix(bilibili.com) using DIRECT"],
    ["info", "[TCP] 192.168.1.23:51248 --> 203.0.113.9:443 match RuleSet(广告拦截) using REJECT"],
    ["info", "[TCP] 🚀 节点选择 --> 🇭🇰 香港 01 的延迟 42ms"],
    ["info", "[TCP] 192.168.1.23:51249 --> cdn.jsdelivr.net:443 match DomainSuffix(jsdelivr.net) using 🚀 节点选择"]
  ];

  // ------------------------------------------------------------------ Tauri IPC
  var callbacks = new Map();
  var nextCbId = 1;
  var listeners = {}; // event -> [handlerId]

  function fireEvent(event, payload) {
    (listeners[event] || []).slice().forEach(function (id) {
      var cb = callbacks.get(id);
      if (cb) cb({ event: event, id: id, payload: payload });
    });
  }

  function ok(v) { return Promise.resolve(v); }

  function profile() {
    return {
      id: "demo-profile",
      name: "示例订阅 · 演示",
      sourceType: "subscription",
      sourcePath: "https://example.com/demo-subscription.yaml",
      sourceSha256: "d1c0…9a4e",
      effectiveSha256: "7f2a…41bd",
      createdAt: iso(86400 * 1000 * 9),
      updatedAt: iso(3600 * 1000 * 5),
      active: true,
      compatibility: {
        compatible: true,
        kernelPreflightPassed: true,
        kernelPreflightOutput: "configuration file test passed",
        rulesCount: RULES.length,
        processRulesCount: 0,
        geositeRulesCount: 0,
        compoundRulesCount: 0,
        ruleSetRulesCount: 2,
        subRuleRulesCount: 0,
        copiedResources: ["广告拦截.yaml", "隐私追踪.yaml"],
        copiedGeoFiles: ["Country.mmdb", "geoip.dat", "geosite.dat"],
        missingResources: [],
        blockingErrors: [],
        warnings: []
      },
      semanticDiff: {
        equivalent: true,
        proxiesCountSource: NODES.length,
        proxiesCountRuntime: NODES.length,
        groupsCountSource: 5,
        groupsCountRuntime: 5,
        rulesCountSource: RULES.length,
        rulesCountRuntime: RULES.length,
        ruleProvidersCountSource: 2,
        ruleProvidersCountRuntime: 2,
        proxyProvidersCountSource: 1,
        proxyProvidersCountRuntime: 1,
        rulesOrderIdentical: true,
        groupsIdentical: true,
        dnsSemanticsIdentical: true,
        nonWhitelistDiffs: [],
        whitelistChanges: [
          { field: "mixed-port", before: "7890", after: "7890", reason: "本机代理端口" },
          { field: "external-controller", before: "0.0.0.0:9090", after: "127.0.0.1:19090", reason: "只允许回环控制器" },
          { field: "dns.listen", before: "0.0.0.0:53", after: "127.0.0.1:1053", reason: "改到回环高位端口" },
          { field: "tun.enable", before: "false", after: "false", reason: "由 Mlash 接管 TUN 开关" }
        ]
      },
      intents: {
        groups: [
          {
            name: "🚀 节点选择",
            groupType: "Selector",
            members: ["♻️ 自动选择", "🇭🇰 香港 01", "🇸🇬 新加坡 01", "🇯🇵 东京 01", "🇺🇸 洛杉矶 01", "DIRECT"],
            ruleCount: 7,
            domainSuffixes: ["googleapis.com", "github.com", "githubusercontent.com", "npmjs.org", "jsdelivr.net"],
            domainRules: [],
            processRules: [],
            compoundRules: [],
            sampleRules: ["DOMAIN-KEYWORD,google", "DOMAIN-SUFFIX,github.com", "DOMAIN-SUFFIX,npmjs.org"],
            hasGeosite: false,
            hasProcessRules: false,
            ruleRange: "第 3–8 条",
            healthCheckUrl: null,
            healthCheckInterval: null,
            healthCheckTimeout: null
          },
          {
            name: "🤖 AI 服务",
            groupType: "Selector",
            members: ["🇺🇸 洛杉矶 01", "🇸🇬 新加坡 01", "🇯🇵 东京 01", "🚀 节点选择"],
            ruleCount: 3,
            domainSuffixes: ["openai.com", "anthropic.com", "claude.ai"],
            domainRules: [],
            processRules: [],
            compoundRules: [],
            sampleRules: ["DOMAIN-SUFFIX,openai.com", "DOMAIN-SUFFIX,anthropic.com", "DOMAIN-SUFFIX,claude.ai"],
            hasGeosite: false,
            hasProcessRules: false,
            ruleRange: "第 9–11 条",
            healthCheckUrl: null,
            healthCheckInterval: null,
            healthCheckTimeout: null
          },
          {
            name: "🎬 流媒体",
            groupType: "Selector",
            members: ["🇸🇬 新加坡 01", "🇭🇰 香港 01", "🚀 节点选择"],
            ruleCount: 3,
            domainSuffixes: ["netflix.com", "youtube.com", "ytimg.com"],
            domainRules: [],
            processRules: [],
            compoundRules: [],
            sampleRules: ["DOMAIN-SUFFIX,netflix.com", "DOMAIN-SUFFIX,youtube.com"],
            hasGeosite: false,
            hasProcessRules: false,
            ruleRange: "第 12–14 条",
            healthCheckUrl: null,
            healthCheckInterval: null,
            healthCheckTimeout: null
          },
          {
            name: "🐟 漏网之鱼",
            groupType: "Selector",
            members: ["🚀 节点选择", "♻️ 自动选择", "DIRECT"],
            ruleCount: 1,
            domainSuffixes: [],
            domainRules: [],
            processRules: [],
            compoundRules: [],
            sampleRules: ["MATCH"],
            hasGeosite: false,
            hasProcessRules: false,
            ruleRange: "第 27 条",
            healthCheckUrl: null,
            healthCheckInterval: null,
            healthCheckTimeout: null
          }
        ],
        doh: {
          found: true,
          enabled: false,
          enhancedMode: "fake-ip",
          listenSource: "0.0.0.0:53",
          listenRuntime: "127.0.0.1:1053",
          dohServers: [],
          nameserverPolicyCount: 4,
          policyDomains: ["+.taobao.com", "+.qq.com", "+.cn", "geosite:cn"],
          proxyServerNameserverCount: 2,
          fakeIpFilterCount: 6
        }
      },
      versions: [
        { versionId: "v-20261224-1", createdAt: iso(3600 * 1000 * 5), note: "订阅自动更新", sha256: "7f2a…41bd" },
        { versionId: "v-20261220-1", createdAt: iso(86400 * 1000 * 5), note: "导入后首次保存", sha256: "3b91…c20f" }
      ],
      subscriptionIntervalMinutes: 1440
    };
  }

  var DEMO_YAML = [
    "# 示例订阅 · 完全合成的演示数据",
    "mixed-port: 7890",
    "external-controller: 0.0.0.0:9090",
    "mode: rule",
    "log-level: info",
    "",
    "dns:",
    "  enable: true",
    "  enhanced-mode: fake-ip",
    "  listen: 0.0.0.0:53",
    "  nameserver:",
    "    - 223.5.5.5",
    "    - 119.29.29.29",
    "",
    "proxies:",
    "  - name: \"🇭🇰 香港 01\"",
    "    type: ss",
    "    server: hk-01.example.com",
    "    port: 443",
    "    cipher: aes-256-gcm",
    "    # password 已在此演示中省略",
    "",
    "proxy-groups:",
    "  - name: \"🚀 节点选择\"",
    "    type: select",
    "    proxies: [\"♻️ 自动选择\", \"🇭🇰 香港 01\", \"🇸🇬 新加坡 01\", DIRECT]",
    "",
    "rules:",
    "  - DOMAIN-SUFFIX,github.com,🚀 节点选择",
    "  - DOMAIN-SUFFIX,openai.com,🤖 AI 服务",
    "  - RULE-SET,广告拦截,REJECT",
    "  - MATCH,🐟 漏网之鱼"
  ].join("\n");

  function takeoverStatus() {
    return {
      systemProxy: {
        state: state.settings.systemProxy.enabled ? "on" : "off",
        services: [{ name: "Wi-Fi", pointsToMlash: state.settings.systemProxy.enabled, currentTarget: "127.0.0.1:7890" }],
        foreign: null,
        lastError: null,
        recoveredAtStartup: false,
        intentEnabled: state.settings.systemProxy.enabled,
        port: state.settings.mixedPort,
        bypass: state.settings.systemProxy.bypass.slice(),
        autoProxyServices: ["Wi-Fi"],
        notes: [],
        coreRunning: state.running
      },
      tun: {
        state: state.settings.tun.enabled && state.running ? "on" : "off",
        device: state.settings.tun.enabled && state.running ? "utun7" : null,
        helperVersion: "0.2.0",
        kernelSha256: "9f2c41d7d9c0a1b2",
        conflict: null,
        lastError: null
      }
    };
  }

  function coreStatus() {
    return {
      running: state.running,
      healthy: state.running,
      pid: state.running ? 41208 : null,
      version: state.running ? "v1.19.36" : null,
      meta: true,
      binaryPath: "/Applications/Mlash.app/Contents/MacOS/mihomo",
      binarySha256: "9f2c41d7d9c0a1b2",
      controllerAddr: "127.0.0.1:19090",
      mixedPort: state.settings.mixedPort,
      restartRequired: false,
      activeProfileId: "demo-profile",
      activeProfileName: "示例订阅 · 演示",
      startedAt: iso(3600 * 1000 * 2),
      lastError: null,
      exitCode: null,
      recentStdout: [
        "time=\"2026-12-25T12:30:11+08:00\" level=info msg=\"REST API listening at: 127.0.0.1:19090\"",
        "time=\"2026-12-25T12:30:11+08:00\" level=info msg=\"Start initial provider 示例订阅 · 演示\"",
        "time=\"2026-12-25T12:30:12+08:00\" level=info msg=\"Mixed(http+socks) proxy listening at: [::]:7890\""
      ],
      recentStderr: []
    };
  }

  function versionReport() {
    return {
      currentVersion: "v1.19.36",
      currentId: "builtin-v1.19.36",
      source: "bundled",
      bundledVersion: "v1.19.36",
      activeSha256: "9f2c41d7d9c0a1b2",
      latestVersion: "v1.19.36",
      updateAvailable: false,
      checkOnStartup: true,
      installedVersions: ["v1.19.36"],
      lastError: null
    };
  }

  function systemProxyStatus() {
    var on = state.settings.systemProxy.enabled;
    return {
      httpEnabled: on,
      httpServer: on ? "127.0.0.1" : null,
      httpPort: on ? 7890 : null,
      httpsEnabled: on,
      httpsServer: on ? "127.0.0.1" : null,
      httpsPort: on ? 7890 : null,
      socksEnabled: false,
      socksServer: null,
      socksPort: null,
      bypassDomains: state.settings.systemProxy.bypass.slice()
    };
  }

  function autostartStatus() {
    return {
      supported: true,
      label: "dev.mlash.desktop",
      enabled: true,
      state: "enabled",
      plistPath: "~/Library/LaunchAgents/dev.mlash.desktop.plist",
      plistExists: true,
      loaded: true,
      runAtLoad: true,
      keepAlive: true,
      programArguments: ["/Applications/Mlash.app/Contents/MacOS/mlash"],
      environment: {},
      stdoutLog: null,
      stderrLog: null,
      error: null,
      note: "登录时自动启动 Mlash"
    };
  }

  var geoStatus = {
    updatedAt: iso(86400 * 1000 * 3),
    files: [
      { name: "Country.mmdb", size: 6812345 },
      { name: "geoip.dat", size: 4123987 },
      { name: "geosite.dat", size: 6213984 }
    ]
  };

  var historyCache = {};
  function trafficHistory(rangeSecs) {
    if (historyCache[rangeSecs]) return historyCache[rangeSecs];
    var step = 1;
    var count = Math.min(600, Math.max(60, Math.floor(rangeSecs / step)));
    var out = [];
    var baseDown = 420000;
    var baseUp = 24000;
    var t = now() - rangeSecs * 1000;
    for (var i = 0; i < count; i++) {
      var wave = Math.sin(i / 9) * 0.5 + Math.sin(i / 23) * 0.35;
      var spike = Math.sin(i / 5) > 0.94 ? 2.2 : 1;
      out.push({
        ts: t + i * 1000,
        up: Math.max(2000, Math.round(baseUp * (1 + wave * 0.5) * spike)),
        down: Math.max(20000, Math.round(baseDown * (1 + wave * 1.1) * spike))
      });
    }
    historyCache[rangeSecs] = out;
    return out;
  }

  function handleInvoke(cmd, args) {
    args = args || {};
    if (cmd.indexOf("plugin:event|") === 0) {
      if (cmd === "plugin:event|listen") {
        (listeners[args.event] = listeners[args.event] || []).push(args.handler);
        return ok(args.handler);
      }
      if (cmd === "plugin:event|unlisten") {
        var list = listeners[args.event] || [];
        var idx = list.indexOf(args.eventId);
        if (idx >= 0) list.splice(idx, 1);
        return ok(null);
      }
      if (cmd === "plugin:event|emit" || cmd === "plugin:event|emit_to") {
        fireEvent(args.event, args.payload);
        return ok(null);
      }
      return ok(null);
    }

    switch (cmd) {
      case "plugin:window|is_visible":
        return ok(true);
      case "plugin:window|is_focused":
        return ok(true);
      case "plugin:window|title":
        return ok("Mlash");
      case "plugin:window|theme":
        return ok("light");
      case "plugin:app|version":
        return ok("0.2.0");
      case "plugin:app|name":
        return ok("Mlash");
      case "plugin:app|identifier":
        return ok("dev.mlash.desktop");
      case "plugin:window|hide":
      case "plugin:window|show":
      case "plugin:window|set_focus":
      case "plugin:window|set_always_on_top":
      case "plugin:window|set_decorations":
      case "plugin:window|set_size":
      case "plugin:window|set_position":
        return ok(null);
      case "plugin:path|resolve_directory":
        return ok("/Applications");

      // ---- 设置
      case "get_settings":
        return ok(state.settings);
      case "save_settings":
        state.settings = Object.assign({}, state.settings, args.settings || {});
        return ok(state.settings);
      case "patch_settings":
        state.settings = Object.assign({}, state.settings, args.patch || {});
        return ok(state.settings);

      // ---- 控制器 / 内核
      case "get_controller_info":
        return ok({
          controllerAddr: "127.0.0.1:19090",
          secret: secret,
          mixedPort: state.settings.mixedPort,
          dnsPort: state.settings.dnsPort
        });
      case "get_core_status":
        return ok(coreStatus());
      case "start_core":
        state.running = true;
        return ok(coreStatus());
      case "stop_core":
        state.running = false;
        return ok(coreStatus());
      case "restart_core":
        state.running = true;
        return ok(coreStatus());

      // ---- 接管
      case "get_system_proxy_status":
        return ok(systemProxyStatus());
      case "get_takeover_status":
        return ok(takeoverStatus());
      case "enable_system_proxy":
        state.settings.systemProxy.enabled = true;
        return ok(takeoverStatus());
      case "disable_system_proxy":
        state.settings.systemProxy.enabled = false;
        return ok(takeoverStatus());
      case "repair_dead_system_proxy":
        return ok(takeoverStatus());
      case "enable_tun":
        state.settings.tun.enabled = true;
        return ok(takeoverStatus());
      case "disable_tun":
        state.settings.tun.enabled = false;
        return ok(takeoverStatus());
      case "install_tun_helper":
      case "uninstall_tun_helper":
        return ok(takeoverStatus());
      case "get_tun_helper_logs":
        return ok([
          "[12:30:10] helper 已就绪，等待内核指令",
          "[12:30:11] TUN 已创建 utun7（mixed 栈，MTU 9000）",
          "[12:30:11] 路由已下发，排除段 3 条"
        ]);
      case "open_login_items_settings":
        return ok(null);

      // ---- 流量
      case "get_traffic_history":
        return ok(trafficHistory(args.rangeSecs || 300));

      // ---- 内核版本
      case "get_core_version_report":
      case "check_kernel_update":
        return ok(versionReport());
      case "set_core_check_on_startup":
        return ok(versionReport());
      case "upgrade_kernel":
      case "rollback_kernel":
        return ok({
          success: true,
          rolledBack: false,
          version: "v1.19.36",
          activeId: "builtin-v1.19.36",
          message: "演示环境不会改动本机内核"
        });

      // ---- 配置
      case "list_profiles":
        return ok([profile()]);
      case "activate_profile":
      case "duplicate_profile":
      case "import_subscription":
      case "import_yaml_file":
      case "refresh_profile_subscription":
      case "set_subscription_interval":
      case "apply_profile_yaml":
      case "rollback_profile_version":
        return ok(profile());
      case "delete_profile":
        return ok(null);
      case "import_clash_verge":
        throw new Error("演示环境不会读取本机 Clash Verge 目录");
      case "import_all_verge_subscriptions":
        return ok({ refreshed: [], unchanged: [], failed: [] });
      case "refresh_all_subscriptions":
        return ok({ refreshed: ["示例订阅 · 演示"], unchanged: [], failed: [] });
      case "discover_clash_verge":
        return ok({
          found: false,
          vergeDir: "~/Library/Application Support/io.github.clash-verge-rev.clash-verge-rev",
          effectiveConfigPath: "",
          effectiveConfigExists: false,
          effectiveConfigSha256: null,
          activeProfileName: null,
          activeProfileFile: null,
          activeProfileType: null,
          mergePresent: false,
          scriptPresent: false,
          vergeMixedPort: null,
          vergeTunEnabled: null,
          rulesetFiles: [],
          providerFiles: [],
          geoFiles: []
        });
      case "read_profile_yaml":
        return ok(DEMO_YAML);
      case "preview_profile_yaml":
        return ok({
          valid: true,
          kernelPreflightPassed: true,
          kernelPreflightOutput: "configuration file test passed",
          semanticDiff: profile().semanticDiff,
          compatibility: profile().compatibility,
          intents: profile().intents
        });
      case "get_enhance_files":
        return ok({
          globalMerge: "",
          globalScript: "",
          profileId: "demo-profile",
          profileMerge: "",
          profileScript: ""
        });
      case "save_enhance_file":
        return ok({
          globalMerge: "",
          globalScript: "",
          profileId: "demo-profile",
          profileMerge: "",
          profileScript: ""
        });

      // ---- 其它
      case "get_autostart_status":
        return ok(autostartStatus());
      case "set_autostart":
        return ok(autostartStatus());
      case "get_geo_data_status":
      case "update_geo_data":
        return ok(geoStatus);
      case "query_mihomo_dns":
        return ok({
          Status: 0,
          Question: [{ Name: args.name || "example.com", Qtype: 1 }],
          Answer: [{ name: args.name || "example.com", type: 1, TTL: 300, data: "198.51.100.24" }]
        });
      case "flush_mihomo_dns":
        return ok(null);
      case "set_mihomo_mode":
        state.configs.mode = args.mode || "rule";
        return ok(null);
      case "export_redacted_diagnostics":
        return ok({
          appVersion: "0.2.0",
          coreVersion: "v1.19.36",
          platform: "macOS (演示)",
          mode: state.configs.mode,
          rulesCount: RULES.length,
          note: "演示页面导出的示例诊断，已脱敏"
        });
    }

    throw new Error("演示页面没有实现命令 " + cmd);
  }

  // ------------------------------------------------------------------ 注册 Tauri 内部对象
  var internals = {
    invoke: function (cmd, args) {
      try {
        return Promise.resolve(handleInvoke(cmd, args)).then(function (v) { return v; });
      } catch (e) {
        return Promise.reject(e);
      }
    },
    transformCallback: function (cb, once) {
      var id = nextCbId++;
      callbacks.set(id, function (payload) {
        if (once) callbacks.delete(id);
        if (cb) cb(payload);
      });
      return id;
    },
    unregisterCallback: function (id) { callbacks.delete(id); },
    runCallback: function (id, data) {
      var cb = callbacks.get(id);
      if (cb) cb(data);
    },
    callbacks: callbacks,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { windowLabel: "main", label: "main" }
    },
    convertFileSrc: function (p) { return p; }
  };
  window.__TAURI_INTERNALS__ = internals;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: function (event, id) {
      var list = listeners[event] || [];
      var i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      callbacks.delete(id);
    }
  };

  // ------------------------------------------------------------------ 拦截 fetch（mihomo 控制器）
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  var CONTROLLER = "http://127.0.0.1:19090";

  function jsonResponse(body, status) {
    return new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { "Content-Type": "application/json" }
    });
  }
  function noContent() {
    return new Response(null, { status: 204 });
  }

  function handleController(url, method, body) {
    var path = url.replace(CONTROLLER, "");
    var pathname = path.split("?")[0];

    if (pathname === "/version") return jsonResponse({ meta: true, version: "v1.19.36" });

    if (pathname === "/configs") {
      if (method === "PATCH" || method === "PUT") {
        try {
          var patch = JSON.parse(body || "{}");
          state.configs = Object.assign({}, state.configs, patch);
          if (patch.mode) state.configs.mode = patch.mode;
        } catch (e) { /* ignore */ }
        return noContent();
      }
      return jsonResponse(state.configs);
    }

    if (pathname === "/proxies") {
      return jsonResponse({ proxies: buildProxies() });
    }

    if (pathname.indexOf("/proxies/") === 0) {
      var rest = pathname.slice("/proxies/".length).split("/");
      var name = decodeURIComponent(rest[0]);
      if (rest[1] === "delay") {
        var d = 40 + Math.floor(Math.random() * 160);
        return jsonResponse({ delay: d });
      }
      if (method === "PUT") {
        try {
          var sel = JSON.parse(body || "{}");
          if (GROUPS[name] && sel && sel.name) GROUPS[name].now = sel.name;
        } catch (e) { /* ignore */ }
        return noContent();
      }
      if (method === "DELETE") {
        if (GROUPS[name]) GROUPS[name].now = undefined;
        return noContent();
      }
    }

    if (pathname.indexOf("/group/") === 0 && pathname.indexOf("/delay") > 0) {
      var gname = decodeURIComponent(pathname.slice("/group/".length).split("/")[0]);
      var result = {};
      var members = (GROUPS[gname] && GROUPS[gname].all) || NODE_NAMES;
      members.forEach(function (m, i) {
        result[m] = 40 + ((i * 37) % 170);
      });
      return jsonResponse(result);
    }

    if (pathname === "/rules") {
      return jsonResponse({ rules: buildRules() });
    }

    if (pathname === "/providers/proxies") {
      return jsonResponse({ providers: provider() });
    }

    if (pathname.indexOf("/providers/proxies/") === 0) {
      return noContent();
    }

    if (pathname === "/providers/rules") {
      return jsonResponse({ providers: ruleProviders() });
    }

    if (pathname.indexOf("/providers/rules/") === 0) {
      return noContent();
    }

    if (pathname === "/connections") {
      if (method === "DELETE") {
        connSeed.length = 0;
        return noContent();
      }
      return jsonResponse(connectionsSnapshot());
    }

    if (pathname.indexOf("/connections/") === 0 && method === "DELETE") {
      var cid = decodeURIComponent(pathname.slice("/connections/".length));
      var idx = -1;
      for (var i = 0; i < connSeed.length; i++) {
        if (connSeed[i][0] === cid) { idx = i; break; }
      }
      if (idx >= 0) connSeed.splice(idx, 1);
      return noContent();
    }

    if (pathname === "/cache/dns/flush") return noContent();

    if (pathname === "/dns/query") {
      return jsonResponse({
        Status: 0,
        Answer: [{ name: "example.com", type: 1, TTL: 300, data: "198.51.100.24" }]
      });
    }

    if (pathname === "/memory") {
      return jsonResponse({ inuse: memoryBytes });
    }

    return jsonResponse({ message: "demo" });
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = (init && init.method) || (input && input.method) || "GET";
    if (url.indexOf(CONTROLLER) === 0) {
      if (init && init.signal && init.signal.aborted) {
        return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
      }
      try {
        return Promise.resolve(handleController(url, method.toUpperCase(), init && init.body));
      } catch (e) {
        return Promise.reject(e);
      }
    }
    if (realFetch) return realFetch(input, init);
    return Promise.reject(new Error("fetch unavailable"));
  };

  // ------------------------------------------------------------------ 拦截 WebSocket（实时流）
  function MockSocket(url) {
    this.url = String(url);
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    this._timers = [];
    this._closed = false;

    var self = this;
    var path = this.url.replace("ws://127.0.0.1:19090", "").split("?")[0];

    this._openTimer = setTimeout(function () {
      if (self._closed) return;
      self.readyState = 1;
      if (typeof self.onopen === "function") self.onopen({});
      self._start(path);
    }, 60);
  }

  MockSocket.prototype._emit = function (payload) {
    if (this._closed || this.readyState !== 1) return;
    var data = typeof payload === "string" ? payload : JSON.stringify(payload);
    if (typeof this.onmessage === "function") {
      this.onmessage({ data: data });
    }
  };

  MockSocket.prototype._every = function (ms, fn) {
    var self = this;
    var tick = function () {
      if (self._closed) return;
      fn();
      if (!self._closed) self._timers.push(setTimeout(tick, ms));
    };
    this._timers.push(setTimeout(tick, ms));
  };

  MockSocket.prototype._start = function (path) {
    var self = this;
    if (path === "/traffic") {
      this._emit({ up: traffic.up, down: traffic.down });
      this._every(1000, function () {
        stepTraffic();
        self._emit({ up: traffic.up, down: traffic.down });
      });
    } else if (path === "/memory") {
      this._emit({ inuse: memoryBytes });
      this._every(1200, function () {
        self._emit({ inuse: memoryBytes });
      });
    } else if (path === "/connections") {
      this._emit(connectionsSnapshot());
      this._every(1000, function () {
        self._emit(connectionsSnapshot());
      });
    } else if (path === "/logs") {
      var i = 0;
      this._every(900, function () {
        var entry = LOG_POOL[i % LOG_POOL.length];
        i += 1;
        self._emit({
          type: entry[0],
          payload: "time=\"" + new Date().toISOString() + "\" " + entry[1]
        });
      });
    }
  };

  MockSocket.prototype.close = function () {
    if (this._closed) return;
    this._closed = true;
    clearTimeout(this._openTimer);
    this._timers.forEach(clearTimeout);
    this._timers = [];
    this.readyState = 3;
    if (typeof this.onclose === "function") this.onclose({ code: 1000, reason: "demo" });
  };

  MockSocket.prototype.send = function () { /* 只读演示 */ };
  MockSocket.prototype.addEventListener = function (type, fn) {
    if (type === "message") this.onmessage = fn;
    if (type === "open") this.onopen = fn;
    if (type === "close") this.onclose = fn;
    if (type === "error") this.onerror = fn;
  };
  MockSocket.prototype.removeEventListener = function () {};
  MockSocket.CONNECTING = 0;
  MockSocket.OPEN = 1;
  MockSocket.CLOSING = 2;
  MockSocket.CLOSED = 3;
  MockSocket.prototype.CONNECTING = 0;
  MockSocket.prototype.OPEN = 1;
  MockSocket.prototype.CLOSING = 2;
  MockSocket.prototype.CLOSED = 3;

  window.WebSocket = function (url) {
    if (String(url).indexOf("ws://127.0.0.1:19090") === 0) return new MockSocket(url);
    return new (window.__RealWebSocket || MockSocket)(url);
  };
  window.WebSocket.prototype = MockSocket.prototype;
  window.WebSocket.CONNECTING = 0;
  window.WebSocket.OPEN = 1;
  window.WebSocket.CLOSING = 2;
  window.WebSocket.CLOSED = 3;

  // ------------------------------------------------------------------ 深链与主题同步
  // 演示页（外层站点）通过 iframe 的 ?page= 指定落地页，通过 postMessage 同步明暗主题。
  try {
    var pageParam = new URLSearchParams(window.location.search).get("page");
    if (pageParam) {
      window.localStorage.setItem(
        "mlash.pendingNavigate",
        JSON.stringify({ page: pageParam, anchor: null })
      );
    }
  } catch (e) { /* 忽略受限存储 */ }

  window.addEventListener("message", function (ev) {
    var data = ev && ev.data;
    if (!data || data.type !== "mlash-demo-theme") return;
    if (data.theme !== "light" && data.theme !== "dark") return;
    state.settings.theme = data.theme;
    // 让 App 重新拉一次 get_settings，套用新的明暗主题
    fireEvent("mlash://state-changed", { origin: "demo-host" });
  });

  // ------------------------------------------------------------------ 演示角标
  function addDemoBadge() {
    if (false) return;
    var make = function () {
      if (document.getElementById("mlash-demo-badge")) return;
      var el = document.createElement("div");
      el.id = "mlash-demo-badge";
      el.textContent = "演示模式 · 全部为合成数据";
      el.style.cssText = [
        "position:fixed", "right:12px", "bottom:10px", "z-index:99999",
        "font:600 11.5px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif",
        "color:#fff", "background:rgba(20,22,30,.72)", "backdrop-filter:blur(10px)",
        "padding:8px 12px", "border-radius:999px", "pointer-events:none",
        "letter-spacing:.02em", "box-shadow:0 6px 20px -8px rgba(0,0,0,.5)"
      ].join(";");
      document.body.appendChild(el);
    };
    if (document.body) make();
    else document.addEventListener("DOMContentLoaded", make);
  }
  addDemoBadge();
})();
