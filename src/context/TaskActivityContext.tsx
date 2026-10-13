import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';

export type TaskActivityType = 'ai' | 'search' | 'audio' | 'sync' | 'code' | 'general';

export interface ActiveTaskItem {
  id: string;
  label: string;
  tabId?: string;
  type?: TaskActivityType;
  startedAt: number;
}

export interface TaskActivityContextType {
  isProcessing: boolean;
  activeTasks: ActiveTaskItem[];
  primaryTask: ActiveTaskItem | null;
  startTask: (id: string, options: { label: string; tabId?: string; type?: TaskActivityType }) => void;
  endTask: (id: string) => void;
  updateTaskLabel: (id: string, label: string) => void;
  isTabBusy: (tabId: string) => boolean;
}

const TaskActivityContext = createContext<TaskActivityContextType>({
  isProcessing: false,
  activeTasks: [],
  primaryTask: null,
  startTask: () => {},
  endTask: () => {},
  updateTaskLabel: () => {},
  isTabBusy: () => false,
});

export const NEXUS_TASK_EVENT_NAME = 'nexus-task-activity';

export interface TaskEventDetail {
  action: 'start' | 'end' | 'update';
  id: string;
  label?: string;
  tabId?: string;
  type?: TaskActivityType;
}

/**
 * Dispatcher global utilisable hors React (services, streaming, background fetch)
 */
export const broadcastTaskActivity = (detail: TaskEventDetail) => {
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent<TaskEventDetail>(NEXUS_TASK_EVENT_NAME, { detail }));
    } catch {}
  }
};

export const TaskActivityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTasks, setActiveTasks] = useState<ActiveTaskItem[]>([]);

  const startTask = useCallback((id: string, options: { label: string; tabId?: string; type?: TaskActivityType }) => {
    setActiveTasks((prev) => {
      const existingIndex = prev.findIndex((t) => t.id === id);
      const newTask: ActiveTaskItem = {
        id,
        label: options.label,
        tabId: options.tabId,
        type: options.type || 'ai',
        startedAt: existingIndex > -1 ? prev[existingIndex].startedAt : Date.now(),
      };
      if (existingIndex > -1) {
        const next = [...prev];
        next[existingIndex] = newTask;
        return next;
      }
      return [...prev, newTask];
    });
  }, []);

  const endTask = useCallback((id: string) => {
    setActiveTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const updateTaskLabel = useCallback((id: string, label: string) => {
    setActiveTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, label } : t))
    );
  }, []);

  // Écouter les événements globaux
  useEffect(() => {
    const handleGlobalEvent = (event: Event) => {
      const customEvt = event as CustomEvent<TaskEventDetail>;
      if (!customEvt.detail || !customEvt.detail.id) return;
      const { action, id, label, tabId, type } = customEvt.detail;
      if (action === 'start') {
        startTask(id, { label: label || 'Traitement en cours...', tabId, type });
      } else if (action === 'end') {
        endTask(id);
      } else if (action === 'update' && label) {
        updateTaskLabel(id, label);
      }
    };

    window.addEventListener(NEXUS_TASK_EVENT_NAME, handleGlobalEvent);
    return () => {
      window.removeEventListener(NEXUS_TASK_EVENT_NAME, handleGlobalEvent);
    };
  }, [startTask, endTask, updateTaskLabel]);

  const isProcessing = activeTasks.length > 0;
  // Le primary task est le dernier task démarré (le plus récent)
  const primaryTask = activeTasks.length > 0 ? activeTasks[activeTasks.length - 1] : null;

  const isTabBusy = useCallback((tabId: string) => {
    return activeTasks.some((t) => t.tabId === tabId);
  }, [activeTasks]);

  return (
    <TaskActivityContext.Provider
      value={{
        isProcessing,
        activeTasks,
        primaryTask,
        startTask,
        endTask,
        updateTaskLabel,
        isTabBusy,
      }}
    >
      {children}
    </TaskActivityContext.Provider>
  );
};

export const useTaskActivity = () => {
  return useContext(TaskActivityContext);
};

/**
 * Hook pour suivre automatiquement le cycle de vie d'une tâche booléenne
 */
export function useTaskTracker(
  taskId: string,
  isActive: boolean,
  options: { label: string; tabId?: string; type?: TaskActivityType }
) {
  const { startTask, endTask, updateTaskLabel } = useTaskActivity();
  const labelRef = useRef(options.label);
  labelRef.current = options.label;

  useEffect(() => {
    if (isActive) {
      startTask(taskId, {
        label: options.label,
        tabId: options.tabId,
        type: options.type,
      });
    } else {
      endTask(taskId);
    }
    return () => {
      endTask(taskId);
    };
  }, [isActive, taskId, options.tabId, options.type, startTask, endTask]);

  useEffect(() => {
    if (isActive) {
      updateTaskLabel(taskId, options.label);
    }
  }, [options.label, isActive, taskId, updateTaskLabel]);
}
