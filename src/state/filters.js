/**
 * Mission AIRA A27 — Team-Level Multi-Select Filter, Search & Sort State
 * Canonical records are 1 object per team (with flattened `members[]` & `mentor`).
 */

import { normalizeState } from '../data/dataLoader.js';

export const FILTER_DIMENSIONS = [
  { key: 'state', label: 'State', field: 'state' },
  { key: 'city', label: 'City', field: 'city' },
  { key: 'college', label: 'College', field: 'college' },
  { key: 'arena', label: 'Arena', field: 'arena' },
];

export function createFilterStore() {
  const state = {
    selected: {
      state: new Set(),
      city: new Set(),
      college: new Set(),
      arena: new Set(),
    },
    search: '',
    paymentFilter: 'All', // 'All' | 'Verified' | 'Pending' | 'Mismatch'
    sort: {
      key: 'registrationId',
      dir: 'asc',
    },
  };

  const listeners = new Set();
  const normalizeDimensionValue = (dimKey, value) =>
    dimKey === 'state' || dimKey === 'city' ? normalizeState(value) : value;

  function emit() {
    for (const cb of listeners) cb(state);
  }

  function matchesDimensions(team, excludeKey = null) {
    for (const dim of FILTER_DIMENSIONS) {
      if (dim.key === excludeKey) continue;
      const set = state.selected[dim.key];
      if (set.size > 0 && !set.has(normalizeDimensionValue(dim.key, team[dim.field]))) {
        return false;
      }
    }
    return true;
  }

  function matchesSearch(team, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    const teamHit =
      (team.registrationId || '').toLowerCase().includes(q) ||
      (team.teamName || '').toLowerCase().includes(q) ||
      (team.college || '').toLowerCase().includes(q) ||
      (team.city || '').toLowerCase().includes(q) ||
      (team.state || '').toLowerCase().includes(q) ||
      (team.arena || '').toLowerCase().includes(q) ||
      (team.contactEmail || '').toLowerCase().includes(q) ||
      (team.utrReference || '').toLowerCase().includes(q) ||
      (team.accountHolderName || '').toLowerCase().includes(q) ||
      (team.bankName || '').toLowerCase().includes(q) ||
      (team.mentor?.name || '').toLowerCase().includes(q);
    if (teamHit) return true;

    return (team.members || []).some(
      (m) =>
        (m.name || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.food || '').toLowerCase().includes(q) ||
        (m.accom || '').toLowerCase().includes(q) ||
        (m.tshirtSize || '').toLowerCase().includes(q)
    );
  }

  function sortTeams(teams) {
    const { key, dir } = state.sort;
    const factor = dir === 'asc' ? 1 : -1;
    const numericKeys = new Set(['squadCount', 'regFeeTotal', 'accomCount', 'accomFeeTotal', 'totalPayable', 'transactionAmount']);

    return [...teams].sort((a, b) => {
      if (numericKeys.has(key)) {
        return ((Number(a[key]) || 0) - (Number(b[key]) || 0)) * factor;
      }
      return String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric: true, sensitivity: 'base' }) * factor;
    });
  }

  return {
    getState() {
      return state;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    toggle(dimKey, value) {
      const set = state.selected[dimKey];
      if (!set) return;
      const normalizedValue = normalizeDimensionValue(dimKey, value);
      if (set.has(normalizedValue)) set.delete(normalizedValue);
      else set.add(normalizedValue);
      emit();
    },

    clearDimension(dimKey) {
      const set = state.selected[dimKey];
      if (!set || set.size === 0) return;
      set.clear();
      emit();
    },

    setSearch(query) {
      state.search = String(query ?? '');
      emit();
    },

    setPaymentFilter(status) {
      state.paymentFilter = status;
      emit();
    },

    toggleSort(key) {
      if (state.sort.key === key) {
        state.sort.dir = state.sort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sort.key = key;
        state.sort.dir = 'asc';
      }
      emit();
    },

    clearAll() {
      let changed = false;
      for (const dim of FILTER_DIMENSIONS) {
        if (state.selected[dim.key].size > 0) {
          state.selected[dim.key].clear();
          changed = true;
        }
      }
      if (state.search !== '') {
        state.search = '';
        changed = true;
      }
      if (changed) emit();
    },

    syncWithDataset(teams) {
      for (const dim of FILTER_DIMENSIONS) {
        const valid = new Set(teams.map((t) => normalizeDimensionValue(dim.key, t[dim.field])));
        for (const val of [...state.selected[dim.key]]) {
          if (!valid.has(val)) state.selected[dim.key].delete(val);
        }
      }
      emit();
    },

    getActiveCount() {
      return FILTER_DIMENSIONS.reduce((sum, dim) => sum + state.selected[dim.key].size, 0);
    },

    getActivePills() {
      const pills = [];
      for (const dim of FILTER_DIMENSIONS) {
        for (const value of state.selected[dim.key]) {
          pills.push({ key: dim.key, label: dim.label, value });
        }
      }
      return pills;
    },

    getOptions(teams, dimKey, seedValues = []) {
      const dim = FILTER_DIMENSIONS.find((d) => d.key === dimKey);
      if (!dim) return [];
      const counts = new Map();
      for (const val of seedValues) {
        const normalizedValue = normalizeDimensionValue(dimKey, val);
        if (!counts.has(normalizedValue)) counts.set(normalizedValue, 0);
      }
      for (const t of teams) {
        const val = normalizeDimensionValue(dimKey, t[dim.field]);
        if (!counts.has(val)) counts.set(val, 0);
      }
      for (const t of teams) {
        if (matchesDimensions(t, dimKey)) {
          const val = normalizeDimensionValue(dimKey, t[dim.field]);
          counts.set(val, (counts.get(val) || 0) + 1);
        }
      }
      const selectedSet = state.selected[dimKey];
      return [...counts.entries()]
        .map(([value, count]) => ({ value, count, selected: selectedSet.has(value) }))
        .sort((a, b) => {
          if (a.selected !== b.selected) return a.selected ? -1 : 1;
          if (a.count !== b.count) return b.count - a.count;
          return a.value.localeCompare(b.value);
        });
    },

    /** Filtered teams by multi-select dimensions (used by Overview & Logistics charts/KPIs) */
    applyDimensions(teams) {
      return teams.filter((t) => matchesDimensions(t));
    },

    /** Filtered + searched + sorted teams (used by Teams table & CSV export) */
    applyTeams(teams) {
      const filtered = teams.filter((t) => matchesDimensions(t) && matchesSearch(t, state.search));
      return sortTeams(filtered);
    },

    /** Filtered + payment status filtered teams (used by Finance verification list) */
    applyPayments(teams) {
      return teams
        .filter((t) => matchesDimensions(t))
        .filter((t) => state.paymentFilter === 'All' || t.paymentStatus === state.paymentFilter)
        .filter((t) => matchesSearch(t, state.search))
        .sort((a, b) => {
          const order = { Mismatch: 0, Pending: 1, Verified: 2 };
          const d = (order[a.paymentStatus] ?? 9) - (order[b.paymentStatus] ?? 9);
          if (d !== 0) return d;
          return a.registrationId.localeCompare(b.registrationId, undefined, { numeric: true });
        });
    },
  };
}
