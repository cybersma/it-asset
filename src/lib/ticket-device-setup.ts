import type { TicketTask } from '../types';

interface DeviceSelection {
  type: 'laptop' | 'pc' | 'monitor' | 'desk_phone';
  id: string;
  task: TicketTask;
}

export interface OnboardingDeviceSetup {
  computer?: DeviceSelection;
  monitor?: DeviceSelection;
  deskPhone?: DeviceSelection;
  deskPhoneTask?: TicketTask;
  computerRequired: boolean;
  monitorRequired: boolean;
  deskPhoneRequired: boolean;
  ready: boolean;
}

export function isComputerSetupTask(task: Pick<TicketTask, 'title'>): boolean {
  return /cài đặt máy tính|\bcomputer\b|\blaptop\b|\bpc\b/i.test(task.title);
}

export function isMonitorSetupTask(task: Pick<TicketTask, 'title'>): boolean {
  return /cài đặt màn hình|\bmonitor\b/i.test(task.title);
}

export function isDeskPhoneSetupTask(task: Pick<TicketTask, 'title'>): boolean {
  return /cài đặt điện thoại bàn|set up desk ?phone/i.test(task.title);
}

export function hasOnboardingDeviceSetupTasks(tasks: TicketTask[]): boolean {
  return tasks.some(task =>
    task.taskType !== 'AUTO' &&
    (
      task.taskType === 'DEVICE' ||
      isComputerSetupTask(task) ||
      isMonitorSetupTask(task)
    )
  );
}

export function getOnboardingDeviceSetup(tasks: TicketTask[]): OnboardingDeviceSetup {
  let computer: DeviceSelection | undefined;
  let monitor: DeviceSelection | undefined;
  let deskPhone: DeviceSelection | undefined;
  const computerTask = [...tasks].reverse().find(item =>
    item.taskType !== 'AUTO' &&
    (item.taskType === 'DEVICE' || isComputerSetupTask(item) || Boolean(item.params?.computerAssetId))
  );
  const monitorTask = [...tasks].reverse().find(item =>
    item.taskType !== 'AUTO' &&
    (isMonitorSetupTask(item) || Boolean(item.params?.monitorAssetId))
  );
  const deskPhoneTask = [...tasks].reverse().find(item => item.taskType !== 'AUTO' && isDeskPhoneSetupTask(item));

  for (const task of [...tasks].reverse()) {
    if (task.taskType === 'DEVICE') {
      const devices = Array.isArray(task.params?.devices) ? task.params.devices : [];
      for (const device of devices) {
        const type = device.type as DeviceSelection['type'];
        if (!device.id || !['laptop', 'pc', 'monitor', 'desk_phone'].includes(type)) continue;
        const selection = { type, id: String(device.id), task };
        if (type === 'monitor') monitor ||= selection;
        else if (type === 'desk_phone') deskPhone ||= selection;
        else computer ||= selection;
      }
    }
  }

  if (!computer) {
    const task = [...tasks].reverse().find(item =>
      item.taskType !== 'AUTO' && item.params?.computerAssetId
    );
    const id = task?.params?.computerAssetId;
    if (task && id) {
      computer = {
        type: task.params?.computerType === 'pc' ? 'pc' : 'laptop',
        id: String(id),
        task
      };
    }
  }

  if (!monitor) {
    const task = [...tasks].reverse().find(item =>
      item.taskType !== 'AUTO' && item.params?.monitorAssetId
    );
    const id = task?.params?.monitorAssetId;
    if (task && id) monitor = { type: 'monitor', id: String(id), task };
  }

  if (!deskPhone) {
    const task = [...tasks].reverse().find(item =>
      item.taskType !== 'AUTO' && item.params?.deskPhoneAssetId
    ) || deskPhoneTask;
    const id = task?.params?.deskPhoneAssetId;
    if (task && id) deskPhone = { type: 'desk_phone', id: String(id), task };
  }

  return {
    computer,
    monitor,
    deskPhone,
    deskPhoneTask,
    computerRequired: Boolean(computerTask),
    monitorRequired: Boolean(monitorTask),
    deskPhoneRequired: Boolean(deskPhoneTask),
    ready: Boolean(
      computer &&
      computer.task.status === 'DONE' &&
      (!monitorTask || (monitor && monitor.task.status === 'DONE')) &&
      (!deskPhoneTask || (deskPhone && deskPhone.task.status === 'DONE'))
    )
  };
}
