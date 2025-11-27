const STORAGE_KEY = 'tab_organizer_state';

const DEFAULT_STATE = {
  lists: [],
  currentListId: null
};

async function loadState() {
  const stored = await chrome.storage.local.get({ [STORAGE_KEY]: DEFAULT_STATE });
  const state = stored[STORAGE_KEY] ?? DEFAULT_STATE;
  return {
    lists: Array.isArray(state.lists) ? state.lists : [],
    currentListId: state.currentListId ?? null
  };
}

async function persistState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}

export { loadState, persistState }; 
