# 支持 Effect 级 Loading 状态（方案 A + 向下兼容）

## 背景

当前 `ez-saga` 仅通过向 `state[modelName]` 派发 `saveState({ loading: true / false })` 维护 Model 级单一布尔值 loading，存在以下限制与问题：

- 无法区分同一个 Model 下不同 `effects` 各自的运行状态。
- 同一 effect 或同 Model 下多个 effect 并发执行时，先结束的任务会直接把 `loading` 置为 `false`，存在并发竞态覆盖。
- `handleEffect` 缺少 `try / catch / finally`，effect 抛错或 HMR 取消时 `loading` 会卡死为 `true`，且未调用 `PromiseMiddleware` 注入的 `_dy_reject`。

## 目标

- 引入顶层独立 `loading` Slice（方案 A），提供 `global`、`models[modelName]`、`effects['modelName/effectName']` 三级布尔 loading 状态。
- 通过引用计数与 `try / catch / finally` 解决并发竞态、异常复位、Promise reject 与 HMR 重载清理问题。
- 默认保持向下兼容，继续同步维护原有 `state[modelName].loading`，并支持通过 `createApp(options)` 自定义配置。

## 范围

- 新增 `src/redux/loading.ts`：纯函数 `loadingReducer` 与实例化 `createLoadingTracker`。
- 修改 `src/redux/typeDeclare.ts` 与 `src/index.ts`：新增并导出 `LoadingState`、`CreateAppOptions` 类型。
- 修改 `src/redux/createApp.ts`：集成顶层 `loading` Slice、改造 `handleEffect` 与 HMR 重置逻辑、增加命名空间冲突校验。
- 新增 `__tests__/effectLoading.test.ts`：覆盖三级 loading、并发计数、异常处理、配置项与 HMR 场景。
- 更新 `README.md`：补充 Effect 级 loading、`createApp(options)` 与导出类型说明。

## 非目标

- 不破坏现有 `state[modelName]` 业务数据结构，不修改已有测试用例以迁就实现。
- 不改变 `ez-saga/vite` 与 `ez-saga/webpack` HMR 插件协议。

## 关键设计

- **State 结构**：`state[loadingNamespace] = { global: boolean, models: Record<string, boolean>, effects: Record<string, boolean> }`，默认 `loadingNamespace = 'loading'`。
- **引用计数与纯函数分离**：`loadingReducer` 为纯函数；每个 `createApp()` 实例独立维护 `LoadingTracker` 计数表，仅在布尔状态发生真实跳变时派发内部 action，避免冗余更新。
- **Generation 隔离**：每次安装或热更新 Model 递增 `generation`，`handleEffect` 结束时核对 `generation`，防止旧任务取消污染新版本计数；HMR 重装时同步清理已删除的旧 effect key 并初始化新 key。
- **异常与 Promise 处理**：`handleEffect` 在 `finally` 复位 loading；在 `catch` 中存在 `_dy_reject` 时调用 `_dy_reject(err)`，防止 `await dispatch(...)` 挂起或导致 `takeEvery` watcher 崩溃。
- **向下兼容**：`legacyModelLoading` 默认为 `true`，仅在 model 级 loading 在 `0 <-> 1` 跳变或 HMR 重置时同步派发 `${modelName}/saveState`。

## 验收标准

- 注册 Model 后 `state.loading` 自动初始化对应 `models[name]` 与 `effects['name/key']` 为 `false`。
- 同 Model 多 effect 并发、同一 effect 多次并发、跨 Model 并发下，`effects` / `models` / `global` 及兼容的 `state[modelName].loading` 均准确无竞态。
- Effect 抛出同步/异步异常时 loading 正确复位、`dispatch` 返回的 Promise 正常 reject，且后续调用仍可用。
- 支持 `loadingNamespace` 与 `legacyModelLoading: false` 配置，命名空间冲突时抛出明确错误。
- HMR 热更新取消运行中任务或增删 effect 后，loading 状态准确重置且无僵尸 key。
- 现有测试与新增测试全部通过，`npm run lint`、`npm run build` 及测试类型检查全部通过。

## 任务清单

### 分析

- [x] 明确方案 A 与向下兼容目标、范围与边界场景
- [x] 确认影响文件、类型定义与现有测试约束

### 实施

- [x] 新增 `src/redux/loading.ts` 实现纯函数 reducer 与引用计数跟踪器
- [x] 更新 `src/redux/typeDeclare.ts`、`src/index.ts`、`src/redux/createApp.ts`
- [x] 同步更新 `README.md` 并编写 `__tests__/effectLoading.test.ts`

### 验证

- [x] 运行 `npm run lint`、`npm run build`、测试目录 `tsc` 检查与全量 `vitest`

### 收尾

- [x] 更新当前进度并重命名为 `-done.md`

## 当前进度

- 已全部完成并通过全部验证（`oxlint` 0 错误、`tsc` 构建与测试类型检查通过、`vitest` 3 个文件 22 条用例全部通过）。

## 风险与阻塞

- 无。
