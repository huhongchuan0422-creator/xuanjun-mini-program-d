# 展示版管理后台与本地 API（第一阶段）

> 本目录是**本地零依赖**的展示验证工具，不是线上服务。
> 所有角色、会话、展示状态、商品数据均为**本地合成/模拟**，不伪造微信身份、不索取手机号、不接触密钥、不上传任何图片原图。

## 1. 运行

在项目根目录执行（Node.js 环境即可，无需 `npm install`）：

```bash
node admin/server.js
```

启动后浏览器打开 `http://127.0.0.1:3000/`（端口见下方待确认项）。

- 监听地址固定 `127.0.0.1`，不对外暴露。
- 如需换端口：`LOCAL_PORT=3100 node admin/server.js`（Windows PowerShell 用 `$env:LOCAL_PORT=3100; node admin/server.js`）。
- 停止：在运行窗口按 `Ctrl + C`。
- 服务只使用 Node 原生 `http` / `fs` / `path`，没有任何第三方依赖，也没有网络外呼。

## 2. API 清单

统一响应壳（沿用真资产 `assets/cloudfunctions/login/index.js` 的契约）：

```json
{ "success": true, "errcode": 0, "errMsg": "ok", "data": {} }
{ "success": false, "errcode": -403, "errMsg": "中文错误说明", "data": null }
```

| 方法 | 路径 | 说明 | 权限 |
|---|---|---|---|
| GET | `/api/display/home` | 首页展示数据 | 公开只读 |
| GET | `/api/display/recommend` | 推荐页展示数据 | 公开只读 |
| GET | `/api/display/store?storeId=AXSC-001&productId=SYN-P001` | 按标识查询展示数据 | 公开只读（标识不符返回 403/404） |
| GET | `/api/session` | 当前本地会话角色、状态与权限 | 公开 |
| POST | `/api/login` | `{"role":"merchant\|ops","simulateExpired":false}` 本地合成角色切换 | 公开（仅本地模拟） |
| POST | `/api/logout` | 回到游客只读态 | 公开 |
| PUT | `/api/admin/store` | 编辑店铺名 / 简介 / 封面图路径 | merchant（仅 AXSC-001） |
| PUT | `/api/admin/product` | 编辑商品名 / 图片路径 / 规格 / 图文 / 占位文案 | merchant（仅 AXSC-001） |
| PUT | `/api/admin/display/status` | `{"displayStatus":"draft\|published"}` 本地展示状态切换 | merchant、ops（最小权限） |
| GET | `/api/admin/audit` | 脱敏审计日志（内存态，重启清空） | merchant、ops |
| GET | `/`、`/app.js`、`/style.css`、`/placeholder-image.svg` | 管理后台静态资源 | 公开（仅本地回环） |
| GET | `/assets/images/<文件名>` | 映射到 `miniprogram/assets/images/`，目录不存在返回 404 | 公开（仅本地回环） |

### 数据契约（首页与推荐页共用同一条店铺/商品记录）

- `storeId = AXSC-001`【用户提供】，`storeName = 蜜柚店`【用户提供】。
- `productId = SYN-P001`【待确认：真实商品ID，当前为合成占位】。
- `price = null` / `priceText = '【待确认：真实价格】'`，`stock = null` / `stockText = '【待确认：真实库存】'`【待确认：真实值】。前端请展示 `priceText` / `stockText`，不要把 `null` 当 0。
- `displayStatus = 'draft' | 'published'`【本团推导·本地测试】，**不是真实发布状态**。
- 图片只存本站相对路径字符串，示例 `/placeholder-image.svg`；真实图片路径与素材【待确认】。`coverImage` / `images` / 图文图片段只接收路径，不接受原图内容、data URI 或外链。

## 3. 角色边界（本地模拟）

| 角色 | 可读 | 可写 |
|---|---|---|
| guest（游客） | 公开展示数据、会话状态 | 无；写接口返回 403 |
| merchant（商家） | 公开展示、本店数据、本店审计 | 仅 `storeId=AXSC-001` 的店铺/商品/展示状态 |
| ops（运营） | 公开展示、审计 | **仅展示状态**；运营细分权限【待确认：运营角色细分】，确认前按最小权限保守处理 |

- 会话用 `simulateExpired: true` 可模拟过期态；过期后所有后台写接口返回 403。
- 会话为纯内存态，服务重启回到 guest。
- 登录接口**不**返回微信 openid / token / 手机号，也**不**调用任何微信接口。

## 4. 数据文件

| 文件 | 作用 |
|---|---|
| `admin/data/seed.json` | 合成种子数据，带来源标签与合成标记；只读基准，服务不会覆盖 |
| `admin/data/state.json` | 运行时状态，由 API 读写；保存后台编辑结果与本地展示状态 |
| `admin/data/state.json.tmp` | 写入时的临时文件，正常情况下会自动重命名为 state.json |

服务首次启动若发现 `state.json` 缺失，会从 `seed.json` 复制一份；已有 `state.json` 不会被覆盖。

### 回滚

1. 停止服务（`Ctrl + C`）。
2. 备份当前 `admin/data/state.json`（如有需要）。
3. 删除 `admin/data/state.json`，或执行 `cp admin/data/seed.json admin/data/state.json`。
4. 重新启动 `node admin/server.js`，展示数据回到合成种子状态（`draft`）。

## 5. 脱敏审计

`GET /api/admin/audit` 返回内存日志，字段为：时间、角色、会话状态、storeId、动作、**仅字段名**（不含字段值）、结果、打码 IP（如 `127.0.0.1` → `127.0.0.x`）。

明确不记录：图片原图内容或二进制、密钥/token、手机号原文、openid/unionid、身份证等敏感信息。日志仅保留最近 100 条，服务重启即清空。

## 6. 本轮不做什么（红线）

- 不发布、不迁移、不买服务器、不配置域名、不接腾讯云、不访问网络。
- 不实现支付/收款成功态、交易成功态、商家入驻、资质 OCR —— 页面只读区仅保留占位并标注「分阶段保留」。
- 不索取手机号、不解密微信用户信息、不伪造微信身份。
- 不上传任何图片原图到业务存储；本目录只放一张本地 SVG 合成占位图。
- 不内置白名单账号或作者锁；角色切换是**本地模拟**，不是真实授权机制。
- 不写真实价格、库存、商品 ID 或密钥；未知项一律 `【待确认】`。

## 7. 待确认清单

1. 【待确认：本地端口】默认 3000，需与前端/测试同学统一（可用 `LOCAL_PORT` 覆盖）。
2. 【待确认：运营角色细分】当前按最小权限：只读展示与审计、仅可改展示状态。
3. 【待确认：真实商品ID】当前合成占位 `SYN-P001`。
4. 【待确认：真实价格 / 库存】当前 `null` + 占位文案。
5. 【待确认：真实图片路径与素材】当前使用本地合成占位图 `/placeholder-image.svg`。
6. 【待确认：本地跨域策略】开发期临时 `Access-Control-Allow-Origin: *`，生产必须收敛。
7. 【分阶段保留】收款、交易、入驻、OCR 的接入方式与时间点。
