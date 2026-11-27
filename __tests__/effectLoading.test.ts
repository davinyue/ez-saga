import { describe, it, expect } from 'vitest';
import ezSaga, { type LoadingState, type ReduxModel } from '../src/index';

interface Deferred<T = void> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Effect 级 Loading 状态（方案 A + 向下兼容）', () => {
  it('createApp 与 regist 后应正确预初始化 global / models / effects 状态', () => {
    const app = ezSaga.createApp();
    expect(app.store.getState().loading).toEqual({
      global: false,
      models: {},
      effects: {},
    });

    const userModel: ReduxModel = {
      name: 'user',
      state: { name: '', loading: false },
      effects: {
        *fetchProfile() {
          yield Promise.resolve();
          return 'ok';
        },
        async updateProfile() {
          return 'updated';
        },
      },
    };
    const emptyEffectsModel: ReduxModel = {
      name: 'staticConfig',
      state: { theme: 'light' },
    };

    app.regist(userModel);
    app.regist(emptyEffectsModel);

    const loading: LoadingState = app.store.getState().loading;
    expect(loading).toEqual({
      global: false,
      models: {
        user: false,
        staticConfig: false,
      },
      effects: {
        'user/fetchProfile': false,
        'user/updateProfile': false,
      },
    });
    // 不污染业务 Model 的 state 结构
    expect(app.store.getState().user).toEqual({ name: '', loading: false });
    expect(app.store.getState().staticConfig).toEqual({ theme: 'light' });
  });

  it('同 Model 下多个不同 effect 并发时应独立跟踪且不相互提前关闭 model/global loading', async () => {
    const deferredA = createDeferred<string>();
    const deferredB = createDeferred<string>();

    const app = ezSaga.createApp();
    app.regist({
      name: 'order',
      state: { list: [], loading: false },
      effects: {
        *fetchList() {
          const result: string = yield deferredA.promise;
          return result;
        },
        async submitOrder() {
          return await deferredB.promise;
        },
      },
    });

    const p1 = app.store.dispatch<string>({ type: 'order/fetchList' });
    const p2 = app.store.dispatch<string>({ type: 'order/submitOrder' });

    // 两个 effect 同时执行中
    let state = app.store.getState();
    expect(state.loading.global).toBe(true);
    expect(state.loading.models.order).toBe(true);
    expect(state.loading.effects['order/fetchList']).toBe(true);
    expect(state.loading.effects['order/submitOrder']).toBe(true);
    expect(state.order.loading).toBe(true);

    // 先结束 fetchList，submitOrder 仍在运行
    deferredA.resolve('list-done');
    expect(await p1).toBe('list-done');

    state = app.store.getState();
    expect(state.loading.effects['order/fetchList']).toBe(false);
    expect(state.loading.effects['order/submitOrder']).toBe(true);
    expect(state.loading.models.order).toBe(true);
    expect(state.loading.global).toBe(true);
    // 向下兼容的 model 级 loading 也不应被提前置为 false
    expect(state.order.loading).toBe(true);

    // 再结束 submitOrder，全部归位
    deferredB.resolve('submit-done');
    expect(await p2).toBe('submit-done');

    state = app.store.getState();
    expect(state.loading.effects['order/fetchList']).toBe(false);
    expect(state.loading.effects['order/submitOrder']).toBe(false);
    expect(state.loading.models.order).toBe(false);
    expect(state.loading.global).toBe(false);
    expect(state.order.loading).toBe(false);
  });

  it('同一 effect 并发多次调用时应通过引用计数避免先结束的任务提前复位', async () => {
    const queue: Deferred<number>[] = [];

    const app = ezSaga.createApp();
    app.regist({
      name: 'task',
      state: { loading: false },
      effects: {
        *run() {
          const deferred = createDeferred<number>();
          queue.push(deferred);
          const result: number = yield deferred.promise;
          return result;
        },
      },
    });

    const p1 = app.store.dispatch<number>({ type: 'task/run' });
    const p2 = app.store.dispatch<number>({ type: 'task/run' });
    expect(queue).toHaveLength(2);

    expect(app.store.getState().loading.effects['task/run']).toBe(true);
    expect(app.store.getState().loading.models.task).toBe(true);
    expect(app.store.getState().loading.global).toBe(true);
    expect(app.store.getState().task.loading).toBe(true);

    // 第一个先结束，第二个仍在运行
    queue[0].resolve(1);
    expect(await p1).toBe(1);

    expect(app.store.getState().loading.effects['task/run']).toBe(true);
    expect(app.store.getState().loading.models.task).toBe(true);
    expect(app.store.getState().loading.global).toBe(true);
    expect(app.store.getState().task.loading).toBe(true);

    // 第二个结束，全部归位
    queue[1].resolve(2);
    expect(await p2).toBe(2);

    expect(app.store.getState().loading.effects['task/run']).toBe(false);
    expect(app.store.getState().loading.models.task).toBe(false);
    expect(app.store.getState().loading.global).toBe(false);
    expect(app.store.getState().task.loading).toBe(false);
  });

  it('跨多个 Model 并发执行时 global / models / effects 应各自准确独立', async () => {
    const dUser = createDeferred<void>();
    const dCart = createDeferred<void>();

    const app = ezSaga.createApp();
    app.regist({
      name: 'user',
      state: { loading: false },
      effects: {
        *load() {
          yield dUser.promise;
        },
      },
    });
    app.regist({
      name: 'cart',
      state: { loading: false },
      effects: {
        *checkout() {
          yield dCart.promise;
        },
      },
    });

    const pUser = app.store.dispatch({ type: 'user/load' });
    const pCart = app.store.dispatch({ type: 'cart/checkout' });

    let state = app.store.getState();
    expect(state.loading.global).toBe(true);
    expect(state.loading.models).toEqual({ user: true, cart: true });
    expect(state.loading.effects).toEqual({
      'user/load': true,
      'cart/checkout': true,
    });

    dUser.resolve();
    await pUser;

    state = app.store.getState();
    expect(state.loading.global).toBe(true);
    expect(state.loading.models).toEqual({ user: false, cart: true });
    expect(state.loading.effects).toEqual({
      'user/load': false,
      'cart/checkout': true,
    });
    expect(state.user.loading).toBe(false);
    expect(state.cart.loading).toBe(true);

    dCart.resolve();
    await pCart;

    state = app.store.getState();
    expect(state.loading.global).toBe(false);
    expect(state.loading.models).toEqual({ user: false, cart: false });
    expect(state.loading.effects).toEqual({
      'user/load': false,
      'cart/checkout': false,
    });
    expect(state.cart.loading).toBe(false);
  });

  it('嵌套调用（putResolve 触发子 effect）时父子 loading 应精确衔接', async () => {
    const innerDeferred = createDeferred<string>();
    const afterInnerDeferred = createDeferred<void>();

    const app = ezSaga.createApp();
    app.regist({
      name: 'flow',
      state: { loading: false },
      effects: {
        *parent(_action, { putResolve }) {
          const innerVal: string = yield putResolve({ type: 'flow/child' });
          yield afterInnerDeferred.promise;
          return `parent:${innerVal}`;
        },
        *child() {
          const val: string = yield innerDeferred.promise;
          return val;
        },
      },
    });

    const pParent = app.store.dispatch<string>({ type: 'flow/parent' });

    expect(app.store.getState().loading.effects['flow/parent']).toBe(true);
    expect(app.store.getState().loading.effects['flow/child']).toBe(true);
    expect(app.store.getState().loading.models.flow).toBe(true);

    innerDeferred.resolve('child-ok');
    // 等待微任务让 child 完成并回到 parent
    await Promise.resolve();
    await Promise.resolve();

    expect(app.store.getState().loading.effects['flow/child']).toBe(false);
    expect(app.store.getState().loading.effects['flow/parent']).toBe(true);
    expect(app.store.getState().loading.models.flow).toBe(true);
    expect(app.store.getState().flow.loading).toBe(true);

    afterInnerDeferred.resolve();
    expect(await pParent).toBe('parent:child-ok');

    expect(app.store.getState().loading.effects['flow/parent']).toBe(false);
    expect(app.store.getState().loading.models.flow).toBe(false);
    expect(app.store.getState().loading.global).toBe(false);
    expect(app.store.getState().flow.loading).toBe(false);
  });

  it('effect 抛错时应安全复位 loading、reject Promise 且不影响后续再次调用', async () => {
    let shouldFail = true;

    const app = ezSaga.createApp();
    app.regist({
      name: 'report',
      state: { loading: false },
      effects: {
        *generate() {
          yield Promise.resolve();
          if (shouldFail) {
            throw new Error('generate failed');
          }
          return 'report-ok';
        },
        async fetchRemote() {
          throw new Error('network error');
        },
      },
    });

    // Generator 抛错
    await expect(
      app.store.dispatch({ type: 'report/generate' })
    ).rejects.toThrow('generate failed');

    let state = app.store.getState();
    expect(state.loading.global).toBe(false);
    expect(state.loading.models.report).toBe(false);
    expect(state.loading.effects['report/generate']).toBe(false);
    expect(state.report.loading).toBe(false);

    // async effect 抛错
    await expect(
      app.store.dispatch({ type: 'report/fetchRemote' })
    ).rejects.toThrow('network error');

    state = app.store.getState();
    expect(state.loading.global).toBe(false);
    expect(state.loading.models.report).toBe(false);
    expect(state.loading.effects['report/fetchRemote']).toBe(false);
    expect(state.report.loading).toBe(false);

    // 抛错后 takeEvery watcher 不应崩溃，后续调用仍正常工作
    shouldFail = false;
    const ret = await app.store.dispatch<string>({ type: 'report/generate' });
    expect(ret).toBe('report-ok');
    expect(app.store.getState().loading.effects['report/generate']).toBe(false);
  });

  it('应支持自定义 loadingNamespace、关闭 legacyModelLoading 以及检测命名冲突', async () => {
    const deferred = createDeferred<void>();

    const app = ezSaga.createApp({
      loadingNamespace: 'effectLoading',
      legacyModelLoading: false,
    });

    // 命名空间冲突应直接抛错
    expect(() => {
      app.regist({
        name: 'effectLoading',
        state: {},
      });
    }).toThrow('conflicts with loading namespace');

    // 空命名空间应抛错
    expect(() => {
      ezSaga.createApp({ loadingNamespace: '   ' });
    }).toThrow('loadingNamespace must be a non-empty string');

    app.regist({
      name: 'profile',
      state: { count: 0 },
      effects: {
        *save() {
          yield deferred.promise;
        },
      },
    });

    const p = app.store.dispatch({ type: 'profile/save' });

    const runningState = app.store.getState();
    expect(runningState.loading).toBeUndefined();
    expect(runningState.effectLoading).toEqual({
      global: true,
      models: { profile: true },
      effects: { 'profile/save': true },
    });
    // 关闭 legacyModelLoading 后不应往业务 model state 写入 loading 字段
    expect(runningState.profile).toEqual({ count: 0 });
    expect('loading' in runningState.profile).toBe(false);

    deferred.resolve();
    await p;

    const doneState = app.store.getState();
    expect(doneState.effectLoading).toEqual({
      global: false,
      models: { profile: false },
      effects: { 'profile/save': false },
    });
    expect(doneState.profile).toEqual({ count: 0 });
  });

  it('HMR 热更新取消运行中任务并增删 effect 时应正确复位和同步 loading 键', async () => {
    const runningDeferred = createDeferred<void>();
    const otherDeferred = createDeferred<void>();

    const app = ezSaga.createApp();
    app.regist({
      name: 'hmrTarget',
      state: { loading: false },
      effects: {
        *oldEffect() {
          yield runningDeferred.promise;
        },
        *keepEffect() {
          yield Promise.resolve();
          return 'v1';
        },
      },
    });
    app.regist({
      name: 'otherModel',
      state: { loading: false },
      effects: {
        *stayRunning() {
          yield otherDeferred.promise;
        },
      },
    });

    // 同时运行 hmrTarget/oldEffect 和 otherModel/stayRunning
    app.store.dispatch({ type: 'hmrTarget/oldEffect' });
    const otherPromise = app.store.dispatch({ type: 'otherModel/stayRunning' });

    expect(app.store.getState().loading.effects['hmrTarget/oldEffect']).toBe(true);
    expect(app.store.getState().loading.models.hmrTarget).toBe(true);
    expect(app.store.getState().hmrTarget.loading).toBe(true);
    expect(app.store.getState().loading.global).toBe(true);

    // 触发 HMR：删除 oldEffect，保留 keepEffect，新增 newEffect
    window.dispatchEvent(
      new CustomEvent('EZ_SAGA_UPDATE_hmrTarget', {
        detail: {
          name: 'hmrTarget',
          state: { loading: false },
          effects: {
            *keepEffect() {
              yield Promise.resolve();
              return 'v2';
            },
            *newEffect() {
              yield Promise.resolve();
              return 'new-ok';
            },
          },
        },
      })
    );

    const afterHmrState = app.store.getState();
    // oldEffect 已清除且不会卡死
    expect('hmrTarget/oldEffect' in afterHmrState.loading.effects).toBe(false);
    expect(afterHmrState.loading.effects['hmrTarget/keepEffect']).toBe(false);
    expect(afterHmrState.loading.effects['hmrTarget/newEffect']).toBe(false);
    expect(afterHmrState.loading.models.hmrTarget).toBe(false);
    expect(afterHmrState.hmrTarget.loading).toBe(false);
    // 其他仍在运行的 model 与 global 不受影响
    expect(afterHmrState.loading.models.otherModel).toBe(true);
    expect(afterHmrState.loading.global).toBe(true);

    // 新 effect 可正常运行并正确切换 loading
    const newRet = await app.store.dispatch<string>({ type: 'hmrTarget/newEffect' });
    expect(newRet).toBe('new-ok');
    expect(app.store.getState().loading.effects['hmrTarget/newEffect']).toBe(false);

    // 即使旧 promise 延迟 resolve，也不应污染新状态
    runningDeferred.resolve();
    await Promise.resolve();
    expect(app.store.getState().loading.models.hmrTarget).toBe(false);

    // 结束 otherModel
    otherDeferred.resolve();
    await otherPromise;
    expect(app.store.getState().loading.global).toBe(false);
    expect(app.store.getState().loading.models.otherModel).toBe(false);
  });
});
