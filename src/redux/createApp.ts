import { configureStore, createSlice, combineReducers } from '@reduxjs/toolkit';
import createSagaMiddleware, { type SagaMiddleware, type Task } from 'redux-saga';
import { call, put, select, takeEvery, putResolve } from 'redux-saga/effects';
import type { Reducer, Action, Store } from 'redux';
import type {
  ReduxModel,
  ReduxApp,
  RegistedModel,
  ReduxSagaModel,
  EffectTool,
  PayloadAction,
  Effect,
  CreateAppOptions,
} from './typeDeclare.js';
import saveState from './defaultReducer.js';
import createPromiseMiddleware from './PromiseMiddleware.js';
import {
  DEFAULT_LOADING_NAMESPACE,
  createLoadingTracker,
  loadingReducer,
  type LoadingTracker,
} from './loading.js';

// 提取公共的 Effect 工具对象，避免在循环中重复创建
const opFun: EffectTool = { call, put, putResolve, select };

/**
 * 统一处理 Effect 的 Generator 函数
 * 提取到外部以减少闭包创建，提升性能
 */
function* handleEffect(
  modelName: string,
  effectKey: string,
  effectFunc: Effect,
  tools: EffectTool,
  loadingTracker: LoadingTracker,
  generation: number,
  action: PayloadAction
) {
  // 开始异步任务设置 loading 状态（支持 global / model / effect 粒度及引用计数）
  const startTransition = loadingTracker.start(modelName, effectKey, generation);
  if (startTransition) {
    yield put(startTransition.action);
    if (startTransition.shouldSyncLegacyLoading) {
      yield put({ type: `${modelName}/saveState`, payload: { loading: startTransition.modelLoading } });
    }
  }

  let hasError = false;
  let error: unknown;
  let ret: any;

  try {
    // 执行 Effect (支持 Generator 或 Promise)
    ret = yield call(effectFunc, action, tools);
  } catch (err) {
    hasError = true;
    error = err;
  } finally {
    // 结束异步任务（含正常完成、异常、取消）时安全复位 loading 状态
    const endTransition = loadingTracker.end(modelName, effectKey, generation);
    if (endTransition) {
      yield put(endTransition.action);
      if (endTransition.shouldSyncLegacyLoading) {
        yield put({ type: `${modelName}/saveState`, payload: { loading: endTransition.modelLoading } });
      }
    }
  }

  if (hasError) {
    if (action._dy_reject) {
      action._dy_reject(error);
      return;
    }
    throw error;
  }

  // 处理 PromiseMiddleware 的回调
  if (action._dy_resolve) {
    action._dy_resolve(ret);
  }
}

/**
 * 获取注册model函数
 */
function getRegistModelFunc(
  store: Store<any, Action<string>>,
  registedModel: RegistedModel,
  allReducers: { [x: string]: Reducer<any, any>; },
  sagaMiddleware: SagaMiddleware<object>,
  runningEffects: Record<string, Task[]>,
  loadingTracker: LoadingTracker,
  loadingNamespace: string
): (model: ReduxModel) => void {
  // 提取的公共模型安装逻辑
  function installModel(model: ReduxSagaModel) {
    // 初始化模型属性
    if (!model.state) model.state = {};
    model.initialState = model.state;
    if (!model.reducers) model.reducers = {};
    // 注入默认的 saveState reducer
    if (!model.reducers.saveState) model.reducers.saveState = saveState;
    if (!model.effects) model.effects = {};

    // 使用 Redux Toolkit 创建 Slice
    const modelSlice = createSlice({
      name: model.name,
      initialState: model.initialState,
      reducers: model.reducers as any
    });

    // 注册 Reducer
    allReducers[model.name] = modelSlice.reducer;
    registedModel[model.name] = model;

    // 动态更新 Store 的 Reducers
    const newReducer = combineReducers(allReducers);
    store.replaceReducer(newReducer);

    // 初始化/重置该 model 在顶层 loading slice 中的条目
    const effectKeys = Object.keys(model.effects);
    const registerResult = loadingTracker.registerModel(model.name, effectKeys);
    store.dispatch(registerResult.action);
    if (registerResult.shouldResetLegacyLoading) {
      store.dispatch({ type: `${model.name}/saveState`, payload: { loading: false } });
    }

    // 注册 Effects
    runningEffects[model.name] = [];
    for (const effectKey of effectKeys) {
      const type = `${model.name}/${effectKey}`;
      console.log('[ez-saga] regist effect:', type);
      const effectFunc = model.effects[effectKey];
      const task = sagaMiddleware.run(function* () {
        // 使用 takeEvery 的参数传递功能，将上下文传入 handleEffect
        // handleEffect(modelName, effectKey, effectFunc, tools, loadingTracker, generation, action)
        yield takeEvery(
          type,
          handleEffect,
          model.name,
          effectKey,
          effectFunc,
          opFun,
          loadingTracker,
          registerResult.generation
        );
      });
      runningEffects[model.name].push(task);
    }
  }

  return function regist(reduxModel: ReduxModel): void {
    const model = {
      ...reduxModel,
      initialState: {}
    } as ReduxSagaModel;

    if (model.name === loadingNamespace) {
      throw new Error(
        `[ez-saga] Model name "${model.name}" conflicts with loading namespace "${loadingNamespace}".`
      );
    }

    if (registedModel[model.name]) {
      return;
    }

    // 安装模型
    installModel(model);

    // 开发环境：注册热更新事件监听
    if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
      const eventName = `EZ_SAGA_UPDATE_${model.name}`;
      const hmrHandler = (e: any) => {
        const newModel = {
          ...(e.detail as ReduxModel),
          initialState: {},
        } as ReduxSagaModel;
        console.log('[ez-saga] Hot updating model:', newModel.name);
        // 1. 取消旧任务
        const tasks = runningEffects[model.name];
        if (tasks && tasks.length) {
          tasks.forEach(task => task.cancel());
        }
        runningEffects[model.name] = [];
        // 2. 安装新模型 (包含更新 Reducer、重置 loading 状态和重启 Effects)
        installModel(newModel);
      };
      window.addEventListener(eventName, hmrHandler);
    }
  };
}

/** 创建store */
export default function create(options: CreateAppOptions = {}): ReduxApp {
  const loadingNamespace = options.loadingNamespace ?? DEFAULT_LOADING_NAMESPACE;
  if (!loadingNamespace.trim()) {
    throw new Error('[ez-saga] loadingNamespace must be a non-empty string.');
  }
  const legacyModelLoading = options.legacyModelLoading ?? true;

  const allReducers: { [x: string]: Reducer<any, any> } = {
    [loadingNamespace]: loadingReducer,
  };
  const registedModel: RegistedModel = {};
  const loadingTracker = createLoadingTracker(legacyModelLoading);

  const sagaMiddleware = createSagaMiddleware();
  const promiseMiddleware = createPromiseMiddleware(registedModel);

  // 使用 configureStore 替代 createStore
  // 自动集成 Redux DevTools，自动组合中间件
  const store = configureStore({
    reducer: combineReducers(allReducers),
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        thunk: false, // 禁用默认的 thunk，因为我们使用 saga
        serializableCheck: false, // 禁用序列化检查，因为 action 中可能包含回调函数 (_dy_resolve)
        immutableCheck: false // 禁用不可变检查，提升开发环境性能
      }).concat(promiseMiddleware, sagaMiddleware),
    devTools: process.env.NODE_ENV !== 'production',
  });

  // 存储运行中的 Effect 任务，用于热更新取消
  const runningEffects: Record<string, Task[]> = {};

  const regist = getRegistModelFunc(
    store,
    registedModel,
    allReducers,
    sagaMiddleware,
    runningEffects,
    loadingTracker,
    loadingNamespace
  );

  return {
    store,
    sagaMiddleware,
    regist
  };
}
