(() => {
  const STORAGE_KEY = 'meus_habitos_data_v1';
  const THEME_KEY = 'meus_habitos_theme_v1';

  const SWATCH_COLORS = [
    '#15803D', // Emerald
    '#0284C7', // Ocean Blue
    '#D97706', // Amber
    '#E11D48', // Rose
    '#0F766E', // Teal
    '#EA580C', // Orange
  ];

  // Date helpers (local timezone safe)
  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDays(isoDate, delta) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    return toIsoDate(dt);
  }

  const todayIso = toIsoDate(new Date());

  function createSeedState() {
    const d1 = addDays(todayIso, -1);
    const d2 = addDays(todayIso, -2);
    const d3 = addDays(todayIso, -3);
    const d4 = addDays(todayIso, -4);
    return {
      habits: [
        { id: 'h-1', name: 'Beber 2L de água', color: '#0284C7', createdAt: d4 },
        { id: 'h-2', name: 'Estudar programação 1h', color: '#15803D', createdAt: d4 },
        { id: 'h-3', name: 'Treinar ou caminhar 30min', color: '#EA580C', createdAt: d4 },
        { id: 'h-4', name: 'Ler 15 minutos', color: '#0F766E', createdAt: d4 },
      ],
      logs: {
        [d4]: ['h-1', 'h-2'],
        [d3]: ['h-1', 'h-2', 'h-3'],
        [d2]: ['h-1', 'h-2', 'h-3', 'h-4'],
        [d1]: ['h-1', 'h-2', 'h-4'],
        [todayIso]: ['h-1'],
      },
    };
  }

  let state = loadState();
  let selectedDate = todayIso;
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth(); // 0..11
  let calendarFilter = 'all'; // 'all' or habitId
  let editingHabitId = null;
  let selectedColor = SWATCH_COLORS[0];
  let toastTimer = null;

  // DOM refs
  const selectedDateLabel = document.getElementById('selected-date-label');
  const statTodayEl = document.getElementById('stat-today');
  const statTodayBarEl = document.getElementById('stat-today-bar');
  const statStreakEl = document.getElementById('stat-streak');
  const statBestStreakEl = document.getElementById('stat-best-streak');
  const statMonthRateEl = document.getElementById('stat-month-rate');
  const statMonthChecksEl = document.getElementById('stat-month-checks');
  const weekStripEl = document.getElementById('week-strip');
  const checklistHeadingEl = document.getElementById('checklist-heading');
  const jumpTodayBtn = document.getElementById('jump-today-btn');
  const habitListEl = document.getElementById('habit-list');
  const monthLabelEl = document.getElementById('month-label');
  const monthHintEl = document.getElementById('month-hint');
  const prevMonthBtn = document.getElementById('prev-month-btn');
  const nextMonthBtn = document.getElementById('next-month-btn');
  const filterPillsEl = document.getElementById('habit-filter-pills');
  const monthGridEl = document.getElementById('month-grid');
  const heatmapLegendEl = document.getElementById('heatmap-legend');

  const addHabitBtn = document.getElementById('add-habit-btn');
  const habitSheetBackdrop = document.getElementById('habit-sheet-backdrop');
  const habitSheetTitle = document.getElementById('habit-sheet-title');
  const habitSheetClose = document.getElementById('habit-sheet-close');
  const habitForm = document.getElementById('habit-form');
  const habitNameInput = document.getElementById('habit-name-input');
  const colorSwatchesEl = document.getElementById('color-swatches');
  const habitDeleteBtn = document.getElementById('habit-delete-btn');

  const themeToggle = document.getElementById('theme-toggle');
  const iconSun = document.getElementById('icon-sun');
  const iconMoon = document.getElementById('icon-moon');

  const menuBtn = document.getElementById('menu-btn');
  const menuBackdrop = document.getElementById('menu-backdrop');
  const menuClose = document.getElementById('menu-close');
  const exportBtn = document.getElementById('export-btn');
  const importInput = document.getElementById('import-input');
  const toastEl = document.getElementById('toast');

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.habits) && parsed.logs) {
          return parsed;
        }
      }
    } catch (_) {}
    return createSeedState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  // Theme
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    iconSun.classList.toggle('hidden', theme !== 'dark');
    iconMoon.classList.toggle('hidden', theme === 'dark');
  }

  themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Check helpers
  function isChecked(habitId, isoDate) {
    const list = state.logs[isoDate];
    return Array.isArray(list) && list.includes(habitId);
  }

  function toggleCheck(habitId, isoDate) {
    const list = Array.isArray(state.logs[isoDate]) ? state.logs[isoDate].slice() : [];
    const idx = list.indexOf(habitId);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(habitId);
    }
    state.logs[isoDate] = list;
    saveState();
    render();
  }

  // Streak calculations
  function computeHabitStreaks(habitId) {
    // Current streak: count backwards from today (or yesterday if not done yet today)
    let current = 0;
    let cursor = isChecked(habitId, todayIso) ? todayIso : addDays(todayIso, -1);
    while (isChecked(habitId, cursor)) {
      current++;
      cursor = addDays(cursor, -1);
    }

    // Best streak across all logged dates
    const dates = Object.keys(state.logs)
      .filter((d) => isChecked(habitId, d))
      .sort();

    let best = 0;
    let run = 0;
    let prev = null;
    for (const d of dates) {
      if (prev && addDays(prev, 1) === d) {
        run++;
      } else {
        run = 1;
      }
      if (run > best) best = run;
      prev = d;
    }

    return { current, best };
  }

  function formatFullDate(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const formatted = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(dt);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }

  // Render functions
  function renderStats() {
    const totalHabits = state.habits.length;
    const doneSelected = state.habits.filter((h) => isChecked(h.id, selectedDate)).length;
    const pct = totalHabits > 0 ? Math.round((doneSelected / totalHabits) * 100) : 0;

    statTodayEl.textContent = `${doneSelected}/${totalHabits}`;
    statTodayBarEl.style.width = `${pct}%`;

    // Best current streak & overall record
    let maxCurrent = 0;
    let maxBest = 0;
    for (const h of state.habits) {
      const s = computeHabitStreaks(h.id);
      if (s.current > maxCurrent) maxCurrent = s.current;
      if (s.best > maxBest) maxBest = s.best;
    }
    statStreakEl.textContent = `${maxCurrent} ${maxCurrent === 1 ? 'dia' : 'dias'}`;
    statBestStreakEl.textContent = `Recorde: ${maxBest}d`;

    // Monthly consistency rate (up to today if viewing current month)
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const now = new Date();
    const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
    const activeDays = isCurrentMonth ? now.getDate() : daysInMonth;

    let monthChecks = 0;
    for (let day = 1; day <= activeDays; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      for (const h of state.habits) {
        if (isChecked(h.id, iso)) monthChecks++;
      }
    }

    const possible = totalHabits * activeDays;
    const monthPct = possible > 0 ? Math.round((monthChecks / possible) * 100) : 0;
    statMonthRateEl.textContent = `${monthPct}%`;
    statMonthChecksEl.textContent = `${monthChecks} checks`;
  }

  function renderWeekStrip() {
    weekStripEl.innerHTML = '';
    const dows = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    for (let offset = -6; offset <= 0; offset++) {
      const iso = addDays(todayIso, offset);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const total = state.habits.length;
      const done = state.habits.filter((h) => isChecked(h.id, iso)).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-pill ${iso === selectedDate ? 'is-selected' : ''}`;

      const dotClass =
        total > 0 && done === total ? 'full' : done > 0 ? 'partial' : '';

      btn.innerHTML = `
        <span class="day-pill-dow">${dows[dt.getDay()]}</span>
        <span class="day-pill-num">${d}</span>
        <span class="day-pill-dot ${dotClass}"></span>
      `;
      btn.addEventListener('click', () => {
        selectedDate = iso;
        render();
      });
      weekStripEl.appendChild(btn);
    }
  }

  function renderChecklist() {
    const isToday = selectedDate === todayIso;
    selectedDateLabel.textContent = formatFullDate(selectedDate);
    checklistHeadingEl.textContent = isToday
      ? 'Check de hoje'
      : `Check de ${selectedDate.slice(8, 10)}/${selectedDate.slice(5, 7)}`;
    jumpTodayBtn.classList.toggle('hidden', isToday);

    habitListEl.innerHTML = '';
    if (state.habits.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-habits';
      li.textContent = 'Nenhum hábito cadastrado ainda. Toque em "+ Hábito" para começar.';
      habitListEl.appendChild(li);
      return;
    }

    state.habits.forEach((habit) => {
      const done = isChecked(habit.id, selectedDate);
      const streaks = computeHabitStreaks(habit.id);

      const li = document.createElement('li');
      li.className = `habit-item ${done ? 'is-done' : ''}`;
      li.style.setProperty('--habit-color', habit.color);

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'habit-check-area';
      checkBtn.innerHTML = `
        <span class="check-circle">${done ? '✓' : ''}</span>
        <span class="habit-info">
          <span class="habit-name"></span>
          <span class="habit-meta">
            <span class="streak-chip">${streaks.current > 0 ? `🔥 ${streaks.current}d seguidos` : 'Comece hoje'}</span>
            <span>· Recorde: ${streaks.best}d</span>
          </span>
        </span>
      `;
      checkBtn.querySelector('.habit-name').textContent = habit.name;
      checkBtn.addEventListener('click', () => toggleCheck(habit.id, selectedDate));

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'habit-edit-btn';
      editBtn.title = 'Editar hábito';
      editBtn.setAttribute('aria-label', `Editar ${habit.name}`);
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', () => openHabitSheet(habit.id));

      li.appendChild(checkBtn);
      li.appendChild(editBtn);
      habitListEl.appendChild(li);
    });
  }

  function renderMonthView() {
    const dt = new Date(viewYear, viewMonth, 1);
    monthLabelEl.textContent = new Intl.DateTimeFormat('pt-BR', {
      month: 'long',
      year: 'numeric',
    }).format(dt);

    // Filter pills
    if (calendarFilter !== 'all' && !state.habits.some((h) => h.id === calendarFilter)) {
      calendarFilter = 'all';
    }

    filterPillsEl.innerHTML = '';
    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = `filter-pill ${calendarFilter === 'all' ? 'active' : ''}`;
    allPill.textContent = 'Todos';
    allPill.addEventListener('click', () => {
      calendarFilter = 'all';
      renderMonthView();
    });
    filterPillsEl.appendChild(allPill);

    state.habits.forEach((h) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `filter-pill ${calendarFilter === h.id ? 'active' : ''}`;
      pill.innerHTML = `<span class="pill-dot" style="background:${h.color}"></span><span></span>`;
      pill.querySelector('span:last-child').textContent = h.name;
      pill.addEventListener('click', () => {
        calendarFilter = h.id;
        renderMonthView();
      });
      filterPillsEl.appendChild(pill);
    });

    const activeHabit =
      calendarFilter === 'all'
        ? null
        : state.habits.find((h) => h.id === calendarFilter) || null;

    monthHintEl.textContent = activeHabit
      ? `Toque em qualquer dia para marcar "${activeHabit.name}"`
      : 'Intensidade diária — toque em um dia para abrir';
    heatmapLegendEl.classList.toggle('hidden', Boolean(activeHabit));

    // Calendar cells
    monthGridEl.innerHTML = '';
    const firstWeekday = dt.getDay(); // 0=Sun
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    for (let i = 0; i < firstWeekday; i++) {
      const spacer = document.createElement('div');
      spacer.className = 'cal-spacer';
      monthGridEl.appendChild(spacer);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const isFuture = iso > todayIso;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(day);
      btn.className = 'cal-day';

      if (isFuture) btn.classList.add('is-future');
      if (iso === todayIso) btn.classList.add('is-today');
      if (iso === selectedDate) btn.classList.add('is-selected-day');

      if (activeHabit) {
        if (isChecked(activeHabit.id, iso)) {
          btn.classList.add('habit-checked');
          btn.style.backgroundColor = activeHabit.color;
        }
      } else {
        const total = state.habits.length;
        const done = state.habits.filter((h) => isChecked(h.id, iso)).length;
        if (total > 0 && done > 0) {
          const ratio = done / total;
          if (ratio >= 1) btn.classList.add('lvl-3');
          else if (ratio >= 0.5) btn.classList.add('lvl-2');
          else btn.classList.add('lvl-1');
        }
      }

      if (!isFuture) {
        btn.addEventListener('click', () => {
          if (activeHabit) {
            toggleCheck(activeHabit.id, iso);
          } else {
            selectedDate = iso;
            render();
          }
        });
      } else {
        btn.disabled = true;
      }

      monthGridEl.appendChild(btn);
    }
  }

  function render() {
    renderStats();
    renderWeekStrip();
    renderChecklist();
    renderMonthView();
  }

  // Month navigation
  prevMonthBtn.addEventListener('click', () => {
    viewMonth--;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear--;
    }
    render();
  });

  nextMonthBtn.addEventListener('click', () => {
    viewMonth++;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear++;
    }
    render();
  });

  jumpTodayBtn.addEventListener('click', () => {
    selectedDate = todayIso;
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    render();
  });

  // Add / Edit Habit Sheet
  function renderSwatches() {
    colorSwatchesEl.innerHTML = '';
    SWATCH_COLORS.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch ${selectedColor === color ? 'is-selected' : ''}`;
      btn.style.backgroundColor = color;
      btn.setAttribute('aria-label', `Cor ${color}`);
      btn.addEventListener('click', () => {
        selectedColor = color;
        renderSwatches();
      });
      colorSwatchesEl.appendChild(btn);
    });
  }

  function openHabitSheet(habitId = null) {
    editingHabitId = habitId;
    if (habitId) {
      const h = state.habits.find((x) => x.id === habitId);
      if (!h) return;
      habitSheetTitle.textContent = 'Editar hábito';
      habitNameInput.value = h.name;
      selectedColor = h.color;
      habitDeleteBtn.classList.remove('hidden');
    } else {
      habitSheetTitle.textContent = 'Novo hábito';
      habitNameInput.value = '';
      selectedColor = SWATCH_COLORS[state.habits.length % SWATCH_COLORS.length];
      habitDeleteBtn.classList.add('hidden');
    }
    renderSwatches();
    habitSheetBackdrop.classList.remove('hidden');
    habitSheetBackdrop.setAttribute('aria-hidden', 'false');
    setTimeout(() => habitNameInput.focus(), 50);
  }

  function closeHabitSheet() {
    editingHabitId = null;
    habitSheetBackdrop.classList.add('hidden');
    habitSheetBackdrop.setAttribute('aria-hidden', 'true');
  }

  addHabitBtn.addEventListener('click', () => openHabitSheet(null));
  habitSheetClose.addEventListener('click', closeHabitSheet);
  habitSheetBackdrop.addEventListener('click', (e) => {
    if (e.target === habitSheetBackdrop) closeHabitSheet();
  });

  habitForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = habitNameInput.value.trim();
    if (!name) return;

    if (editingHabitId) {
      const h = state.habits.find((x) => x.id === editingHabitId);
      if (h) {
        h.name = name;
        h.color = selectedColor;
      }
      showToast('Hábito atualizado!');
    } else {
      state.habits.push({
        id: `h-${Date.now()}`,
        name,
        color: selectedColor,
        createdAt: todayIso,
      });
      showToast('Hábito adicionado!');
    }

    saveState();
    closeHabitSheet();
    render();
  });

  habitDeleteBtn.addEventListener('click', () => {
    if (!editingHabitId) return;
    state.habits = state.habits.filter((h) => h.id !== editingHabitId);
    Object.keys(state.logs).forEach((d) => {
      state.logs[d] = state.logs[d].filter((id) => id !== editingHabitId);
    });
    saveState();
    closeHabitSheet();
    render();
    showToast('Hábito removido');
  });

  // Menu & Backup
  function closeMenu() {
    menuBackdrop.classList.add('hidden');
    menuBackdrop.setAttribute('aria-hidden', 'true');
  }

  menuBtn.addEventListener('click', () => {
    menuBackdrop.classList.remove('hidden');
    menuBackdrop.setAttribute('aria-hidden', 'false');
  });
  menuClose.addEventListener('click', closeMenu);
  menuBackdrop.addEventListener('click', (e) => {
    if (e.target === menuBackdrop) closeMenu();
  });

  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meus-habitos-backup-${todayIso}.json`;
    a.click();
    URL.revokeObjectURL(url);
    closeMenu();
    showToast('Backup exportado!');
  });

  importInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || !Array.isArray(parsed.habits) || !parsed.logs) {
          throw new Error('Formato inválido');
        }
        state = parsed;
        saveState();
        render();
        closeMenu();
        showToast('Backup restaurado!');
      } catch (_) {
        showToast('Arquivo inválido');
      }
      importInput.value = '';
    };
    reader.readAsText(file);
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  initTheme();
  render();
})();
