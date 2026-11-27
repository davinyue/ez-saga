/** 默认reducer */
import type { Reducer } from 'redux';
import type { PayloadAction } from './typeDeclare.js';

const saveState: Reducer<any, PayloadAction> = (state: any, action: PayloadAction) => {
  if (!action.payload) {
    return state;
  }
  let newStat = {
    ...state,
    ...action.payload
  };
  return newStat;
};

export default saveState;
