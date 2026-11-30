# ez-saga

`ez-saga` 是一个基于 `@reduxjs/toolkit`、`redux` 和 `redux-saga` 封装的轻量级状态管理库，采用 **Elm 风格的模块化单向数据流（Flux / MVU 变体）** 并借鉴 `dva` 的集中式 Model 组织模式，让 Redux + Redux-Saga 的日常开发更简洁、直观、易维护。

## 为什么选择 ez-saga？

在传统的 Redux + Redux-Saga 项目中，开发者往往需要在多个目录之间来回维护 Action Types、Action Creators、Reducers 以及 Saga Watchers，样板代码繁琐。`ez-saga` 将同一业务模块的状态与逻辑聚合在一个 **Model** 中，并提供自动注册、内置状态合并、自动 `loading`、Promise 化 `dispatch` 以及现代构建工具热更新（HMR）支持。

| 特性 | ez-saga | dva | 原生 Redux + Saga |
| :--- | :--- | :--- | :--- |
| **模型组织** | 集中式（`state` + `reducers` + `effects`） | 集中式 | 分散（Actions / Reducers / Watchers 分离） |
| **TypeScript 支持** | 一等公民，完整类型导出 | 较弱 / 需手动补充 | 完整但样板多 |
| **热更新（HMR）** | 开箱即用（内置 Vite & Webpack 5 插件） | 已停更 / 难维护 | 需手动编写复杂逻辑 |
| **API 复杂度** | 极简（`createApp`、`regist`） | 简单 | 样板代码较多 |
| **构建工具** | 原生支持 Vite & Webpack 5（ESM） | 绑定旧版构建链 | 工具无关 |
| **框架解耦** | 不绑定特定框架，可自由搭配 `react-redux` 等 | 强绑定 Umi / 特定生态 | 工具无关 |

## 核心特性

- **集中式 Model 架构**：将 `state`、`reducers`、`effects` 定义在同一个对象中，通过 `app.regist(model)` 动态注册，底层自动通过 Redux Toolkit 的 `createSlice`、`combineReducers` 和 `store.replaceReducer` 挂载，并自动为每个 effect 启动 `takeEvery` 监听。
- **内置 `saveState` Reducer**：注册 Model 时会自动注入默认的 `saveState` reducer（若 Model 未自定义），支持直接将 `payload` 浅合并到当前模块状态，免去大量重复的字段更新 reducer。
- **细粒度自动 `loading` 状态管理**：内置顶层 `loading` Slice（`state.loading`），通过引用计数自动维护全局（`global`）、Model 级（`models[modelName]`）与具体 Effect 级（`effects['modelName/effectName']`）三级布尔状态，并在异常或 HMR 取消时自动复位；同时默认向下兼容原有 `state[modelName].loading` 同步更新。
- **Promise 化 `dispatch`**：内置 `PromiseMiddleware`，当 `dispatch` 一个 `effect` Action（`modelName/effectName`）时会返回 `Promise`，可直接 `await` 获取该 effect 的返回值。
- **灵活的 Effect 写法**：`effects` 同时支持 Generator 函数（配合 `{ call, put, putResolve, select }` 工具）以及普通异步函数（`async/await` / 返回 `Promise`）。
- **内置 Vite & Webpack 5 HMR 插件**：开发期间修改 Model 文件时自动取消旧 Saga 任务、热替换 Reducer 并重启 Effects，无需刷新页面。
- **现代工程支持**：默认开启开发环境 Redux DevTools，输出标准 ESM 与完整 `.d.ts` 类型声明。

## 架构设计与数据流向

### 设计模式

`ez-saga` 的整体设计可概括为 **Elm 风格的模块化单向数据流架构（Elm-style Flux / MVU 变体）**，按架构维度拆解由以下标准模式组合而成：

| 架构维度 | 对应模式 | 在 `ez-saga` 中的体现 |
| :--- | :--- | :--- |
| **整体交互架构** | **MVU（Model-View-Update） / Flux 单向数据流** | `state`（Model）→ `UI`（View）→ `dispatch` → `reducers`（Update）→ 新 `state` |
| **模块组织模式** | **Ducks 模式 / Feature Slice（特性切片）** | 按业务功能纵向聚合 `name`、`state`、`reducers`、`effects` 于单个 `Model` 文件，取代按技术角色分散的目录结构 |
| **副作用编排模式** | **Saga / Process Manager（流程管理器）** | `effects` 基于 `redux-saga` 的 `takeEvery` 监听 Action，集中编排异步调用（`call`）、状态读取（`select`）、自动 `loading` 与状态回写（`put`） |
| **业务逻辑风格** | **事务脚本（Transaction Script）+ 不可变状态容器** | 每个 `effect` 按过程式步骤完成业务用例，最终由纯函数 Reducer 生成新的不可变 State |

> **与 DDD 领域模型的边界说明**：这里的 `Model` 是面向应用层的**状态容器与用例编排模块**（类似 Application Service + ViewModel），而非 DDD 中的充血领域模型（Domain Model）。对于常规中后台或交互型前端业务，直接使用 `ez-saga` 的 Model 组织逻辑即可保持高开发效率；若业务包含复杂领域规则（如复杂计价、审批流状态机等），建议将纯领域逻辑抽离到框架无关的 Domain 层，由 `ez-saga` 的 `effects` 负责用例编排、`state`/`reducers` 负责向视图输出只读状态投影。

### 数据流向

与 `dva` 一致，`ez-saga` 遵循清晰的单向数据流：所有状态变更都始于视图层或业务逻辑发出的 `dispatch(action)`，经中间件按同步/异步分流后，最终统一由纯函数 Reducer 更新 `Redux Store`，并驱动视图自动重渲染。

```mermaid
flowchart TB
    UI["视图层 View<br/>React 组件 / 页面交互"]
    MW["中间件层 Middleware<br/>PromiseMiddleware · SagaMiddleware"]
    Reducers["Model Reducers（同步更新）<br/>自定义 Reducers + 内置 saveState"]
    Effects["Effects（异步副作用）<br/>Generator / async 函数<br/>call · put · putResolve · select"]
    Loading["自动 Loading 管理<br/>LoadingTracker · loadingReducer"]
    Server[("外部服务 / API<br/>接口请求 · 异步任务")]
    Store[("Redux Store（State）<br/>state[modelName] · state.loading")]

    UI -->|"1. dispatch(action)<br/>type: 'model/method'"| MW
    MW -->|"2a. 同步 Action<br/>匹配 Reducer"| Reducers
    MW -->|"2b. 异步 Action<br/>匹配 Effect（takeEvery）"| Effects

    Effects -->|"4. put / putResolve<br/>触发 Reducer 或 saveState"| Reducers
    Effects -->|"自动引用计数<br/>开始 / 结束 / 异常复位"| Loading
    Effects <-->|"3. call 调用异步服务"| Server
    Effects -.->|"Promise 结果回传<br/>resolve(返回值) / reject(错误)"| UI

    Reducers -->|"5. 纯函数计算新状态"| Store
    Loading -->|"更新 global / models / effects"| Store
    Store -->|"6. useSelector / connect<br/>驱动视图自动更新"| UI
    Store -.->|"select 读取当前状态"| Effects

    classDef view fill:#e8f4fd,stroke:#1677ff,stroke-width:2px,color:#0f172a
    classDef mw fill:#f3e8ff,stroke:#7c3aed,stroke-width:1.5px,color:#1e1b4b
    classDef effect fill:#fff7ed,stroke:#ea580c,stroke-width:2px,color:#431407
    classDef reducer fill:#ecfdf5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef server fill:#f1f5f9,stroke:#64748b,stroke-width:1.5px,stroke-dasharray:5 5,color:#1e293b
    classDef loading fill:#fefce8,stroke:#ca8a04,stroke-width:1.5px,color:#422006
    classDef store fill:#eef2ff,stroke:#4f46e5,stroke-width:2px,color:#1e1b4b

    class UI view
    class MW mw
    class Effects effect
    class Reducers reducer
    class Server server
    class Loading loading
    class Store store
```

### 流转步骤说明

1. **视图触发 Action**：组件交互调用 `dispatch({ type: '${modelName}/${methodName}', payload })`。
2. **中间件拦截与分流**：
   - **同步路径（Reducer）**：匹配 Model `reducers`（含自动注入的 `saveState`）的 Action 直接进入 Reducer 同步计算新状态。
   - **异步路径（Effect）**：`PromiseMiddleware` 识别到已注册的 Effect 后会立即返回一个 `Promise` 给调用方（支持 `await dispatch(...)`），随后由 `SagaMiddleware` 通过 `takeEvery` 触发对应 Effect。
3. **异步副作用与自动 Loading**：
   - Effect 执行前，内置 `LoadingTracker` 通过引用计数自动更新顶层 `state.loading`（`global`、`models[modelName]`、`effects['modelName/effectName']`），并默认兼容同步 `state[modelName].loading`。
   - Effect 内可通过 `call`（或 `async/await`）调用外部异步接口，通过 `select` 读取当前 Store 状态。
   - 无论 Effect 正常结束、抛出异常还是被 HMR 取消，`finally` 均会自动安全复位对应的 loading 状态，并将返回值 `resolve`（或异常 `reject`）回传给 `dispatch` 返回的 `Promise`。
4. **回写状态（`put` / `putResolve`）**：Effect 获取异步结果后，通过 `put` 或 `putResolve` 派发同步 Action（如自定义 Reducer 或内置 `${modelName}/saveState`）交给 Reducer 处理。
5. **纯函数更新 Store**：各 Model 经 Redux Toolkit `createSlice` 生成的 Reducer 与内置 `loadingReducer` 共同产出新的不可变状态并写入 `Redux Store`。
6. **视图自动重渲染**：组件通过 `useSelector` 或 `connect` 订阅 `state[modelName]` 与 `state.loading`，状态变化后自动更新视图，形成完整闭环。

## 环境要求、依赖限制与安装

### 运行与环境限制

- **Node.js**：`>= 22.22.2`
- **npm**：`>= 6.0.0`
- **模块格式（ESM-only）**：从 `v19.0.0` 起，`ez-saga` 声明为原生 ESM 包（`"type": "module"`），且其内置运行时依赖 `magic-string@^1.4.5` 同样仅提供 ESM 产物：
  - 浏览器/应用打包需使用支持 ESM 的现代构建工具（如 Vite、Webpack 5 等）；
  - 在 Node.js 环境中运行（例如加载 `ez-saga/vite` 或 `ez-saga/webpack`）需使用 Node `>= 22.22.2`（原生支持 `import` 以及 CommonJS 环境下的 `require(esm)`）；
  - 构建产物目标语法为 `ESNext`，若宿主项目需要兼容旧浏览器，需由宿主构建工具统一降级转译。

### Peer 依赖限制（宿主项目必须安装）

`ez-saga` 将以下核心库声明为 `peerDependencies`，宿主项目需自行安装并满足对应主版本区间：

| 依赖包 | 版本限制 | 说明 |
| :--- | :--- | :--- |
| `@reduxjs/toolkit` | `^2.11.2`（`>= 2.11.2 < 3.0.0`） | 核心 Store 与 Slice 管理（已验证至 `2.15.x`） |
| `redux` | `^5.0.1`（`>= 5.0.1 < 6.0.0`） | Redux 核心运行时与类型定义 |
| `redux-saga` | `^1.4.2`（`>= 1.4.2 < 2.0.0`） | 异步副作用调度（已验证至 `1.6.x`） |

### 内置运行时依赖（随包自动安装）

| 依赖包 | 版本范围 | 说明 |
| :--- | :--- | :--- |
| `magic-string` | `^1.4.5` | ESM-only，供内置 Vite / Webpack HMR 插件改写源码并生成 SourceMap |
| `merge-source-map` | `^1.1.0` | 供 Webpack HMR Loader 合并上游 SourceMap |
| `tslib` | `^2.9.1` | TypeScript 运行时辅助函数 |

### 可选集成与工具链兼容说明

- **React / React-Redux**：`ez-saga` 核心不强绑定 React；配合 React 使用时需搭配 `react-redux@^9.0.0` 与 `react` / `react-dom`（`^18.0.0 || ^19.0.0`，`v19.0.0` 已基于 React `19.3.x` 与 `react-redux@9.3.x` 验证）。
- **Vite HMR 插件（`ez-saga/vite`）**：面向支持 ESM 插件的 Vite 环境（已基于 Vite `8.x` 验证）。
- **Webpack HMR 插件（`ez-saga/webpack`）**：仅支持 Webpack `5.x`（已基于 Webpack `5.113.x` 验证）。
- **TypeScript 项目**：包入口通过 `package.json` 的 `"exports"` 提供条件类型声明，建议宿主 `tsconfig.json` 使用 `"moduleResolution": "bundler"` 或 `"nodenext"`（已基于 TypeScript `7.0.x` 验证）。

### 安装

安装 `ez-saga` 及其 peer 依赖：

```bash
npm install ez-saga @reduxjs/toolkit redux redux-saga
```

如果在 React 项目中使用，请同时安装 `react-redux`：

```bash
npm install react-redux
```

## 快速上手

### 1. 定义 Model

新建 `src/models/counterModel.ts`：

```ts
import type { ReduxModel } from 'ez-saga';

export const modelName = 'counter';

export interface CounterState {
  count: number;
  loading: boolean;
}

const counterModel: ReduxModel = {
  /** Model 唯一标识（同时作为 Redux store 中的 state 命名空间） */
  name: modelName,

  /** 初始状态 */
  state: {
    count: 0,
    loading: false,
  } as CounterState,

  /** 同步状态更新函数 */
  reducers: {
    increment(state: CounterState) {
      return {
        ...state,
        count: state.count + 1,
      };
    },
    decrement(state: CounterState) {
      return {
        ...state,
        count: state.count - 1,
      };
    },
    reset(state: CounterState) {
      return {
        ...state,
        count: 0,
      };
    },
  },

  /** 异步副作用（支持 Generator 或 async 函数） */
  effects: {
    *asyncIncrement(action, { put, select }) {
      const step = action.payload?.step ?? 1;

      // 模拟异步请求
      yield new Promise((resolve) => setTimeout(resolve, 1000));

      // 读取当前状态
      const currentCount: number = yield select(
        (state: Record<string, CounterState>) => state[modelName].count
      );

      // 使用内置的 saveState reducer 更新状态
      yield put({
        type: `${modelName}/saveState`,
        payload: {
          count: currentCount + step,
        },
      });

      // 返回值可通过 await dispatch(...) 获取
      return currentCount + step;
    },
  },
};

export default counterModel;
```

### 2. 创建应用实例并注册 Model

在入口文件（例如 `src/main.tsx`）中创建 `ez-saga` 应用、注册 Model，并将 `app.store` 传入 `react-redux` 的 `Provider`：

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import ezSaga from 'ez-saga';
import counterModel from './models/counterModel';
import Counter from './Counter';

// 创建 ez-saga 实例
const app = ezSaga.createApp();

// 动态注册 Model（同名 Model 重复注册会被自动忽略）
app.regist(counterModel);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider store={app.store}>
      <Counter />
    </Provider>
  </React.StrictMode>
);
```

### 3. 在组件中使用

#### 函数组件（Hooks）

```tsx
import { useDispatch, useSelector } from 'react-redux';
import type { LoadingState } from 'ez-saga';
import { modelName, type CounterState } from './models/counterModel';

interface RootState {
  loading: LoadingState;
  [modelName]: CounterState;
}

export default function Counter() {
  const dispatch = useDispatch();
  const count = useSelector((state: RootState) => state[modelName].count);
  // 精准订阅具体 effect 的 loading 状态（也支持 state.loading.models[modelName] 与 state.loading.global）
  const asyncIncrementLoading = useSelector(
    (state: RootState) => state.loading.effects[`${modelName}/asyncIncrement`]
  );

  const handleAsyncIncrement = async () => {
    // dispatch effect 会返回 Promise，可直接获取 effect 的返回值
    const nextCount = await dispatch({
      type: `${modelName}/asyncIncrement`,
      payload: { step: 2 },
    });
    console.log('异步更新后的计数:', nextCount);
  };

  return (
    <div>
      <div>当前计数: {count}</div>
      <div>状态: {asyncIncrementLoading ? '加载中...' : '就绪'}</div>

      <button onClick={() => dispatch({ type: `${modelName}/increment` })}>
        增加 +1
      </button>
      <button onClick={() => dispatch({ type: `${modelName}/decrement` })}>
        减少 -1
      </button>
      <button onClick={() => dispatch({ type: `${modelName}/reset` })}>
        重置
      </button>
      <button onClick={handleAsyncIncrement} disabled={asyncIncrementLoading}>
        异步增加 +2
      </button>
    </div>
  );
}
```

#### 类组件（`connect`）

```tsx
import React from 'react';
import { connect } from 'react-redux';
import type { Dispatch } from 'ez-saga';
import { modelName, type CounterState } from './models/counterModel';

interface CounterProps {
  count: number;
  loading: boolean;
  dispatch: Dispatch;
}

class Counter extends React.Component<CounterProps> {
  handleIncrement = () => {
    this.props.dispatch({ type: `${modelName}/increment` });
  };

  handleAsyncIncrement = async () => {
    const nextCount = await this.props.dispatch<number>({
      type: `${modelName}/asyncIncrement`,
      payload: { step: 1 },
    });
    console.log('最新计数:', nextCount);
  };

  render() {
    const { count, loading } = this.props;
    return (
      <div>
        <div>当前计数: {count}</div>
        <div>状态: {loading ? '加载中...' : '就绪'}</div>
        <button onClick={this.handleIncrement}>增加 +1</button>
        <button onClick={this.handleAsyncIncrement}>异步增加 +1</button>
      </div>
    );
  }
}

function mapStateToProps(state: Record<string, CounterState>) {
  const model = state[modelName];
  return {
    count: model?.count ?? 0,
    loading: model?.loading ?? false,
  };
}

export default connect(mapStateToProps)(Counter);
```

## Model 热更新（HMR）

`ez-saga` 内置了 Vite 与 Webpack 5 的热更新插件。开发环境下修改 Model 文件后，插件会通过浏览器 `window` 自定义事件（`EZ_SAGA_UPDATE_<modelName>`）通知运行时自动完成：
1. 取消该 Model 正在运行的旧 Saga 任务；
2. 替换注册新的 Reducer；
3. 重新启动该 Model 的所有 Effects。

> **约定**：需要启用 HMR 的 Model 文件需使用默认导出（`export default`），且文件中包含 `name` 属性以及 `state` / `initialState` / `reducers` / `effects` 字段之一。

### Vite 配置

在 `vite.config.ts` 中引入 `ez-saga/vite`（插件仅在开发模式 `serve` 下生效）：

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import ezSagaHmr from 'ez-saga/vite';

export default defineConfig({
  plugins: [
    react(),
    ezSagaHmr(),
  ],
});
```

### Webpack 5 配置

在 `webpack.config.js`（ESM 或 CommonJS）中引入 `ez-saga/webpack`：

```js
// ESM（package.json 声明 "type": "module" 或使用 .mjs）
import EzSagaWebpackPlugin from 'ez-saga/webpack';

export default {
  // ...
  plugins: [
    new EzSagaWebpackPlugin(),
  ],
};
```

```js
// CommonJS（Node >= 22.22.2 原生支持加载 ESM）
const EzSagaWebpackPlugin = require('ez-saga/webpack').default;

module.exports = {
  // ...
  plugins: [
    new EzSagaWebpackPlugin(),
  ],
};
```

插件会自动在 `post` 阶段挂载内置 loader，并合并上游（如 `ts-loader`）产生的 SourceMap。

## API 参考

### `ezSaga.createApp(options?: CreateAppOptions): ReduxApp`

创建一个新的 `ez-saga` 应用实例。可选参数 `options`：

| 参数 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `loadingNamespace` | `string` | `'loading'` | 顶层 `loading` Slice 在 Store 中的命名空间；业务 Model 的 `name` 不可与之重名 |
| `legacyModelLoading` | `boolean` | `true` | 是否向下兼容继续同步派发 `${modelName}/saveState({ loading })` 更新 `state[modelName].loading` |

返回对象包含：

| 属性 | 类型 | 说明 |
| :--- | :--- | :--- |
| `store` | `Store` | 基于 Redux Toolkit `configureStore` 创建的 Store 实例（非生产环境默认启用 Redux DevTools） |
| `sagaMiddleware` | `SagaMiddleware` | 内部创建的 Redux-Saga 中间件实例 |
| `regist` | `(model: ReduxModel) => void` | 动态注册 Model 的方法 |

### `LoadingState`

顶层 `state[loadingNamespace]` 的数据结构：

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `global` | `boolean` | 任意 Model 的任意 Effect 正在执行时为 `true` |
| `models` | `Record<string, boolean>` | 各 Model 级 loading 状态，key 为 `model.name` |
| `effects` | `Record<string, boolean>` | 各 Effect 级 loading 状态，key 为 `${model.name}/${effectName}` |

### `ReduxModel`

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `name` | `string` | 是 | Model 唯一名称，对应 Store 中的 state key 及 Action 前缀 `${name}/${actionName}` |
| `state` | `any` | 否 | 初始状态，默认 `{}` |
| `reducers` | `Record<string, (state, action) => newState>` | 否 | 同步 reducer 集合；若未定义 `saveState`，会自动注入默认浅合并的 `saveState` |
| `effects` | `Record<string, (action, tool) => Generator \| Promise \| any>` | 否 | 异步副作用集合，支持 Generator 或普通函数 / `async` 函数 |

### `EffectTool`

`effect(action, tool)` 第二个参数提供的工具集合（来自 `redux-saga/effects`）：

| 方法 | 说明 |
| :--- | :--- |
| `call` | 调用异步或同步函数并获取结果 |
| `put` | 派发 Action（非阻塞） |
| `putResolve` | 派发 Action 并等待其 Promise 结果 |
| `select` | 从 Redux Store 中读取当前状态 |

### 内置行为说明

- **Action 命名规范**：派发 Reducer 或 Effect 统一使用 `type: '${modelName}/${methodName}'`。
- **内置 `saveState`**：直接派发 `{ type: '${modelName}/saveState', payload: { ... } }` 即可浅合并更新对应 Model 的状态；如果 `payload` 为空则返回原状态。
- **细粒度自动 `loading` 与向下兼容**：
  - `createApp()` 自动挂载顶层 `loading` Slice（默认 `state.loading`），按引用计数维护 `global`、`models[modelName]` 和 `effects['modelName/effectName']`，并发触发多个或同一 `effect` 时不会相互提前覆盖；
  - 无论 `effect` 正常完成、抛出异常还是被 HMR 取消，均会在 `finally` 中安全复位 loading 状态；当 `effect` 抛错时，`dispatch` 返回的 `Promise` 会正确 `reject`；
  - 默认 `legacyModelLoading: true` 会同时在 Model 级状态切换时同步派发 `${modelName}/saveState({ loading })` 以保持向下兼容；若新项目仅使用 `state.loading`，可配置 `createApp({ legacyModelLoading: false })` 关闭。
- **导出的 TypeScript 类型**：`ez-saga` 根入口导出 `PayloadAction`、`EffectTool`、`Effect`、`ModelReducer`、`ModelEffect`、`ReduxModel`、`ReduxApp`、`LoadingState`、`CreateAppOptions`、`Dispatch`、`Action`。

## 本地开发命令

```bash
# 构建 lib 产物与类型声明
npm run build

# 代码静态检查（oxlint）
npm run lint

# 运行单元测试（Vitest）
npm run test

# 启动 Vitest UI 面板
npm run test:ui

# 启动示例项目（Vite + HMR 演示）
npm run dev:example
```

## License

[MIT](./LICENSE)
