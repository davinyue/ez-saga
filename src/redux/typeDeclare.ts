/** 类型申明 */
import type {
  Action as ReduxAction, Store, Reducer, UnknownAction
} from 'redux';
import type { Action, SagaMiddleware } from 'redux-saga';
import type { PutEffect, SelectEffect } from 'redux-saga/effects';

/** payload action类型 */
export interface PayloadAction extends UnknownAction, ReduxAction<string> {
  /** 类型 */
  type: string,
  /** 载体 */
  payload?: any,
  [extraProps: string]: any;
}

declare module 'redux' {
  export interface Dispatch {
    <R = any>(action: PayloadAction, ...extraArgs: any[]): Promise<R>;
  }
}

/** 工具 */
export interface EffectTool {
  /** 调用异步函数, 并获得该异步函数的结果 */
  call: (...args: any[]) => any,
  /** 分发异步action */
  put: <A extends Action>(action: A) => PutEffect<A>,
  /** 分发同步action */
  putResolve: <A extends Action>(action: A) => PutEffect<A>,
  /** 从store从获取状态 */
  select: ((selectFunc: (state: any) => any) => SelectEffect) | (() => SelectEffect)
}

/** Effect函数类型 */
export interface Effect {
  (action: PayloadAction, tool: EffectTool): Generator | Promise<any> | any;
}

/** ModelReducer定义 */
export interface ModelReducer {
  [key: string]: Reducer<any, PayloadAction>;
}


/** ModelEffect定义 */
export interface ModelEffect {
  [key: string]: Effect;
}

export interface ReduxModel {
  name: string,
  state?: any;
  reducers?: ModelReducer
  effects?: ModelEffect;
}

export interface ReduxSagaModel extends ReduxModel {
  initialState: any,
  reducerPath: string
  reducers: ModelReducer
}

export interface RegistedModel {
  [key: string]: ReduxModel
}

/** 顶层 Loading 状态结构 */
export interface LoadingState {
  /** 任意 model 的任意 effect 正在执行 */
  global: boolean;
  /** 各 model 级 loading 状态，key 为 model.name */
  models: Record<string, boolean>;
  /** 各 effect 级 loading 状态，key 为 `${model.name}/${effectName}` */
  effects: Record<string, boolean>;
}

/** createApp 配置选项 */
export interface CreateAppOptions {
  /** 顶层 loading slice 的命名空间，默认 'loading' */
  loadingNamespace?: string;
  /** 是否向下兼容继续同步更新 state[modelName].loading，默认 true */
  legacyModelLoading?: boolean;
}

/** app */
export interface ReduxApp {
  store: Store<any, ReduxAction>,
  sagaMiddleware: SagaMiddleware<object>;
  regist: (model: ReduxModel) => void;
}


export interface ReduxSagaModel extends ReduxModel {
  initialState: any,
  reducers: ModelReducer
}
