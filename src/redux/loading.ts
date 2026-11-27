import type { Reducer } from 'redux';
import type { LoadingState } from './typeDeclare.js';

/** 默认顶层 loading 命名空间 */
export const DEFAULT_LOADING_NAMESPACE = 'loading';

/** 内部 loading 状态更新 Action 类型 */
export const LOADING_ACTION_TYPES = {
  REGISTER_MODEL: '@@ez-saga/LOADING_REGISTER_MODEL',
  UPDATE: '@@ez-saga/LOADING_UPDATE',
} as const;

/** 注册/热更新 Model 时的 loading 同步负载 */
export interface RegisterModelLoadingPayload {
  modelName: string;
  registeredEffectTypes: string[];
  removedEffectTypes: string[];
  global: boolean;
}

/** 单个 Effect 状态变化时的 loading 同步负载 */
export interface UpdateLoadingPayload {
  modelName: string;
  effectType: string;
  effectLoading: boolean;
  modelLoading: boolean;
  global: boolean;
}

export type LoadingAction =
  | {
    type: typeof LOADING_ACTION_TYPES.REGISTER_MODEL;
    payload: RegisterModelLoadingPayload;
  }
  | {
    type: typeof LOADING_ACTION_TYPES.UPDATE;
    payload: UpdateLoadingPayload;
  };

/** 注册 Model 后返回的计数跟踪结果 */
export interface RegisterModelResult {
  generation: number;
  action: LoadingAction;
  shouldResetLegacyLoading: boolean;
}

/** Effect 启动或结束后的状态更新描述 */
export interface EffectLoadingTransition {
  action: LoadingAction;
  shouldSyncLegacyLoading: boolean;
  modelLoading: boolean;
}

/** 单个 Model 的运行中 Effect 计数元数据 */
interface ModelLoadingMeta {
  generation: number;
  effectKeys: string[];
  effectCounts: Map<string, number>;
  activeCount: number;
}

/** Loading 状态跟踪器接口 */
export interface LoadingTracker {
  registerModel: (modelName: string, effectKeys: string[]) => RegisterModelResult;
  start: (modelName: string, effectKey: string, generation: number) => EffectLoadingTransition | null;
  end: (modelName: string, effectKey: string, generation: number) => EffectLoadingTransition | null;
}

/** 创建初始 Loading 状态 */
export function createInitialLoadingState(): LoadingState {
  return {
    global: false,
    models: {},
    effects: {},
  };
}

/** 判断是否为内部 Loading Action */
function isLoadingAction(action: unknown): action is LoadingAction {
  if (typeof action !== 'object' || action === null || !('type' in action)) {
    return false;
  }
  const type = (action as { type: unknown }).type;
  return (
    type === LOADING_ACTION_TYPES.REGISTER_MODEL
    || type === LOADING_ACTION_TYPES.UPDATE
  );
}

/**
 * 顶层 Loading Slice 纯函数 Reducer
 * 仅在对应层级字段值真正变化时创建新引用，减少无关订阅重渲染
 */
export const loadingReducer: Reducer<LoadingState, LoadingAction> = (
  state = createInitialLoadingState(),
  action
) => {
  if (!isLoadingAction(action)) {
    return state;
  }

  if (action.type === LOADING_ACTION_TYPES.REGISTER_MODEL) {
    const { modelName, registeredEffectTypes, removedEffectTypes, global } = action.payload;

    let nextModels = state.models;
    if (state.models[modelName] !== false) {
      nextModels = {
        ...state.models,
        [modelName]: false,
      };
    }

    let effectsChanged = false;
    const nextEffects: Record<string, boolean> = { ...state.effects };

    for (const removedType of removedEffectTypes) {
      if (Object.prototype.hasOwnProperty.call(nextEffects, removedType)) {
        delete nextEffects[removedType];
        effectsChanged = true;
      }
    }

    for (const effectType of registeredEffectTypes) {
      if (nextEffects[effectType] !== false) {
        nextEffects[effectType] = false;
        effectsChanged = true;
      }
    }

    const finalEffects = effectsChanged ? nextEffects : state.effects;
    if (
      state.global === global
      && nextModels === state.models
      && finalEffects === state.effects
    ) {
      return state;
    }

    return {
      global,
      models: nextModels,
      effects: finalEffects,
    };
  }

  const { modelName, effectType, effectLoading, modelLoading, global } = action.payload;
  const nextModels = state.models[modelName] === modelLoading
    ? state.models
    : {
      ...state.models,
      [modelName]: modelLoading,
    };
  const nextEffects = state.effects[effectType] === effectLoading
    ? state.effects
    : {
      ...state.effects,
      [effectType]: effectLoading,
    };

  if (
    state.global === global
    && nextModels === state.models
    && nextEffects === state.effects
  ) {
    return state;
  }

  return {
    global,
    models: nextModels,
    effects: nextEffects,
  };
};

/**
 * 创建与单次 createApp 实例绑定的 Loading 计数跟踪器
 * 通过 in-flight 引用计数避免并发竞态，通过 generation 隔离 HMR 重载前的旧任务
 */
export function createLoadingTracker(legacyModelLoading: boolean): LoadingTracker {
  const modelsMeta = new Map<string, ModelLoadingMeta>();
  let totalActiveCount = 0;

  return {
    registerModel(modelName: string, effectKeys: string[]): RegisterModelResult {
      const prevMeta = modelsMeta.get(modelName);
      const prevActiveCount = prevMeta?.activeCount ?? 0;
      const generation = (prevMeta?.generation ?? 0) + 1;

      totalActiveCount = Math.max(0, totalActiveCount - prevActiveCount);

      const nextKeySet = new Set(effectKeys);
      const removedEffectTypes = prevMeta
        ? prevMeta.effectKeys
          .filter((key) => !nextKeySet.has(key))
          .map((key) => `${modelName}/${key}`)
        : [];
      const registeredEffectTypes = effectKeys.map((key) => `${modelName}/${key}`);

      modelsMeta.set(modelName, {
        generation,
        effectKeys: [...effectKeys],
        effectCounts: new Map<string, number>(),
        activeCount: 0,
      });

      return {
        generation,
        action: {
          type: LOADING_ACTION_TYPES.REGISTER_MODEL,
          payload: {
            modelName,
            registeredEffectTypes,
            removedEffectTypes,
            global: totalActiveCount > 0,
          },
        },
        shouldResetLegacyLoading: legacyModelLoading && prevActiveCount > 0,
      };
    },

    start(modelName: string, effectKey: string, generation: number): EffectLoadingTransition | null {
      const meta = modelsMeta.get(modelName);
      if (!meta || meta.generation !== generation) {
        return null;
      }

      const prevEffectCount = meta.effectCounts.get(effectKey) ?? 0;
      const prevModelCount = meta.activeCount;
      const prevTotalCount = totalActiveCount;

      meta.effectCounts.set(effectKey, prevEffectCount + 1);
      meta.activeCount = prevModelCount + 1;
      totalActiveCount = prevTotalCount + 1;

      const effectChanged = prevEffectCount === 0;
      const modelChanged = prevModelCount === 0;
      const globalChanged = prevTotalCount === 0;

      if (!effectChanged && !modelChanged && !globalChanged) {
        return null;
      }

      return {
        action: {
          type: LOADING_ACTION_TYPES.UPDATE,
          payload: {
            modelName,
            effectType: `${modelName}/${effectKey}`,
            effectLoading: true,
            modelLoading: true,
            global: true,
          },
        },
        shouldSyncLegacyLoading: legacyModelLoading && modelChanged,
        modelLoading: true,
      };
    },

    end(modelName: string, effectKey: string, generation: number): EffectLoadingTransition | null {
      const meta = modelsMeta.get(modelName);
      if (!meta || meta.generation !== generation) {
        return null;
      }

      const prevEffectCount = meta.effectCounts.get(effectKey) ?? 0;
      if (prevEffectCount === 0) {
        return null;
      }

      const nextEffectCount = prevEffectCount - 1;
      const nextModelCount = Math.max(0, meta.activeCount - 1);
      const nextTotalCount = Math.max(0, totalActiveCount - 1);

      if (nextEffectCount === 0) {
        meta.effectCounts.delete(effectKey);
      } else {
        meta.effectCounts.set(effectKey, nextEffectCount);
      }
      meta.activeCount = nextModelCount;
      totalActiveCount = nextTotalCount;

      const effectChanged = nextEffectCount === 0;
      const modelChanged = nextModelCount === 0;
      const globalChanged = nextTotalCount === 0;

      if (!effectChanged && !modelChanged && !globalChanged) {
        return null;
      }

      const nextModelLoading = nextModelCount > 0;
      return {
        action: {
          type: LOADING_ACTION_TYPES.UPDATE,
          payload: {
            modelName,
            effectType: `${modelName}/${effectKey}`,
            effectLoading: nextEffectCount > 0,
            modelLoading: nextModelLoading,
            global: nextTotalCount > 0,
          },
        },
        shouldSyncLegacyLoading: legacyModelLoading && modelChanged,
        modelLoading: nextModelLoading,
      };
    },
  };
}
