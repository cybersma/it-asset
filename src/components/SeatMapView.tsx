import React, { UIEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  Armchair,
  Building2,
  Check,
  FileDown,
  Laptop as LaptopIcon,
  Mail,
  LoaderCircle,
  MapPin,
  Maximize2,
  Minimize2,
  Monitor as MonitorIcon,
  Phone,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  Users,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { api } from '../lib/api';
import { Company, DesktopPC, Laptop, Monitor, SeatMap, SeatMapLabel, UserEmployee } from '../types';
import { useLanguage } from '../providers/LanguageProvider';
import { ConfirmModal } from './ConfirmModal';

interface SeatMapViewProps {
  users: UserEmployee[];
  companies: Company[];
  laptops: Laptop[];
  pcs: DesktopPC[];
  monitors: Monitor[];
  canEdit?: boolean;
}

const createMapLabelId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, marker => {
  const random = Math.floor(Math.random() * 16);
  return (marker === 'x' ? random : (random & 0x3) | 0x8).toString(16);
});

const matchesSeatSearch = (user: UserEmployee, query: string) => {
  const digits = query.replace(/\D/g, '');
  return user.fullName.toLocaleLowerCase().includes(query)
    || Boolean(digits && (user.phone || '').replace(/\D/g, '').includes(digits));
};

const DragEmployee: React.FC<{ user: UserEmployee; companyName?: string; disabled?: boolean }> = ({
  user,
  companyName,
  disabled = false
}) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `employee:${user.id}`,
    disabled
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{ transform: CSS.Translate.toString(transform) }}
      {...attributes}
      {...listeners}
      className={`w-full rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-300 hover:shadow ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <span className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
          {user.fullName.trim().charAt(0).toUpperCase() || '?'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold text-slate-800">{user.fullName}</span>
          <span className="mt-0.5 block truncate text-[11px] text-slate-500">{user.employeeId}</span>
          <span className="mt-1 block truncate text-[10px] text-slate-400">
            {[user.department, companyName].filter(Boolean).join(' · ')}
          </span>
        </span>
      </span>
    </button>
  );
};

const DragPc: React.FC<{ pc: DesktopPC; disabled?: boolean }> = ({ pc, disabled = false }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `pc:${pc.id}`, disabled });
  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{ transform: CSS.Translate.toString(transform) }}
      {...attributes}
      {...listeners}
      className={`w-full rounded-lg border border-emerald-200 bg-white p-3 text-left shadow-sm transition hover:border-emerald-400 hover:shadow ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <span className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <MonitorIcon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold text-slate-800">{pc.sharedName}</span>
          <span className="mt-0.5 block truncate text-[11px] text-slate-500">{pc.pcNumber}</span>
        </span>
      </span>
    </button>
  );
};

interface SeatCellProps {
  seatKey: string;
  row: number;
  column: number;
  employee?: UserEmployee;
  pc?: DesktopPC;
  isSeat: boolean;
  highlighted?: boolean;
  highlightLabel: string;
  layoutEditing: boolean;
  dragEnabled: boolean;
  addSeatLabel: string;
  layoutTool: 'seat' | 'merge' | 'unmerge' | 'label' | 'unlabel';
  unmergeSeatLabel: string;
  isMergeSelection: boolean;
  isCovered: boolean;
  spanDirection?: 'horizontal' | 'vertical';
  onCellClick: (seatKey: string) => void;
  onSelectEmployee: (userId: string, seatBounds: DOMRect) => void;
}

const SeatCell: React.FC<SeatCellProps> = ({
  seatKey,
  row,
  column,
  employee,
  pc,
  isSeat,
  highlighted = false,
  highlightLabel,
  layoutEditing,
  dragEnabled,
  addSeatLabel,
  layoutTool,
  unmergeSeatLabel,
  isMergeSelection,
  isCovered,
  spanDirection,
  onCellClick,
  onSelectEmployee
}) => {
  const draggable = useDraggable({ id: `seat:${seatKey}`, disabled: (!employee && !pc) || layoutEditing || !isSeat || !dragEnabled });
  const droppable = useDroppable({ id: `seat:${seatKey}`, disabled: layoutEditing || !isSeat || isCovered || !dragEnabled });
  const setNodeRef = (node: HTMLButtonElement | null) => {
    draggable.setNodeRef(node);
    droppable.setNodeRef(node);
  };

  if (isCovered) {
    return <div aria-hidden="true" style={{ gridRow: row + 1, gridColumn: column + 1 }} />;
  }

  if (!isSeat && !layoutEditing) {
    return <div aria-hidden="true" className="aspect-square min-h-[112px]" style={{ gridRow: row + 1, gridColumn: column + 1 }} />;
  }

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{
        transform: CSS.Translate.toString(draggable.transform),
        gridRow: spanDirection === 'vertical' ? `${row + 1} / span 2` : row + 1,
        gridColumn: spanDirection === 'horizontal' ? `${column + 1} / span 2` : column + 1
      }}
      {...draggable.attributes}
      {...draggable.listeners}
      disabled={layoutEditing && Boolean(employee || pc) && layoutTool !== 'unmerge'}
      title={layoutEditing
        ? spanDirection && layoutTool === 'unmerge'
          ? unmergeSeatLabel
          : employee
            ? employee.fullName
            : pc
              ? pc.sharedName
              : `${row + 1}-${column + 1}`
        : undefined}
      className={`relative flex ${spanDirection ? 'aspect-auto min-h-[112px]' : 'aspect-square min-h-[112px]'} ${
        spanDirection === 'vertical' ? 'min-h-[232px]' : ''
      } flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border p-2 text-center transition ${
        !isSeat
          ? 'border-dashed border-slate-300 bg-slate-100/80 text-slate-400 hover:border-blue-400 hover:bg-blue-50'
          : employee
            ? 'border-blue-200 bg-blue-50 text-blue-950 shadow-sm'
            : pc
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950 shadow-sm'
            : spanDirection
              ? 'border-amber-300 bg-amber-50 text-amber-900 shadow-sm'
              : 'border-dashed border-slate-300 bg-white text-slate-400 hover:border-blue-300 hover:bg-blue-50/50'
      } ${droppable.isOver ? 'ring-2 ring-blue-500 ring-offset-2' : ''} ${
        draggable.isDragging ? 'opacity-35' : ''
      } ${isMergeSelection ? 'ring-2 ring-violet-500 ring-offset-2' : ''} ${highlighted ? '!border-amber-500 !bg-amber-100 !text-amber-950 ring-4 ring-amber-400 ring-offset-2 shadow-lg shadow-amber-200/70' : ''}
      `}
      aria-label={employee ? `${employee.fullName}, ${employee.phone || '--'}` : pc ? pc.sharedName : `Seat ${row + 1}-${column + 1}`}
      data-seat-map-employee-id={employee?.id}
      onClick={event => {
        if (layoutEditing) {
          onCellClick(seatKey);
        } else if (employee) {
          onSelectEmployee(employee.id, event.currentTarget.getBoundingClientRect());
        }
      }}
    >
      {highlighted && (
        <span aria-hidden="true" className="absolute right-1 top-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[8px] font-extrabold leading-none text-white shadow">
          {highlightLabel}
        </span>
      )}
      {!isSeat ? (
        <span className="text-[10px] font-medium">{addSeatLabel}</span>
      ) : employee ? (
        <>
          <span className="w-full whitespace-normal text-xs font-bold leading-snug text-slate-800 [overflow-wrap:anywhere]">
            {employee.fullName}
          </span>
          <span className="w-full whitespace-normal font-mono text-sm font-semibold leading-snug text-blue-700 [overflow-wrap:anywhere]">
            {employee.phone || '--'}
          </span>
        </>
      ) : pc ? (
        <>
          <MonitorIcon className="h-5 w-5 text-emerald-600" />
          <span className="w-full whitespace-normal text-xs font-bold leading-snug text-slate-800 [overflow-wrap:anywhere]">
            {pc.sharedName}
          </span>
          <span className="w-full whitespace-normal font-mono text-[11px] leading-snug text-emerald-700 [overflow-wrap:anywhere]">
            {pc.pcNumber}
          </span>
        </>
      ) : (
        <>
          {layoutEditing ? <X className="h-5 w-5" /> : <Armchair className="h-5 w-5" />}
          <span className="text-[10px] font-medium">{row + 1}-{column + 1}</span>
        </>
      )}
    </button>
  );
};

const UnassignedDropZone: React.FC<{
  children: React.ReactNode;
  label: string;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}> = ({ children, label, onScroll, scrollRef }) => {
  const { setNodeRef, isOver } = useDroppable({ id: 'unassigned' });
  return (
    <div
      ref={node => {
        setNodeRef(node);
        scrollRef.current = node;
      }}
      onScroll={onScroll}
      className={`max-h-[60vh] min-h-48 overflow-y-auto rounded-xl border p-3 transition ${
        isOver ? 'border-blue-400 bg-blue-50 ring-2 ring-blue-200' : 'border-slate-200 bg-slate-50'
      }`}
      aria-label={label}
    >
      {children}
    </div>
  );
};

export const SeatMapView: React.FC<SeatMapViewProps> = ({ users, companies, laptops, pcs, monitors, canEdit = false }) => {
  const { t } = useLanguage();
  const activeCompanies = useMemo(() => companies.filter(company => company.status === 'ACTIVE'), [companies]);
  const [companyId, setCompanyId] = useState('');
  const [seatMaps, setSeatMaps] = useState<SeatMap[]>([]);
  const [selectedMapId, setSelectedMapId] = useState('');
  const [seatSearch, setSeatSearch] = useState('');
  const [highlightUserId, setHighlightUserId] = useState('');
  const [loadingMaps, setLoadingMaps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showUnassigned, setShowUnassigned] = useState(false);
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [employeePopoverPosition, setEmployeePopoverPosition] = useState({ top: 16, left: 16 });
  const [layoutEditing, setLayoutEditing] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const [draftSeatCells, setDraftSeatCells] = useState<string[]>([]);
  const [draftSeatSpans, setDraftSeatSpans] = useState<Record<string, 'horizontal' | 'vertical'>>({});
  const [draftMapLabels, setDraftMapLabels] = useState<SeatMapLabel[]>([]);
  const [layoutTool, setLayoutTool] = useState<'seat' | 'merge' | 'unmerge' | 'label' | 'unlabel'>('seat');
  const [mergeAnchor, setMergeAnchor] = useState<string | null>(null);
  const [labelAnchor, setLabelAnchor] = useState<string | null>(null);
  const [pendingLabelArea, setPendingLabelArea] = useState<Omit<SeatMapLabel, 'id' | 'text'> | null>(null);
  const [labelText, setLabelText] = useState('');
  const [editingMapLabelId, setEditingMapLabelId] = useState<string | null>(null);
  const [draftFloor, setDraftFloor] = useState('');
  const [draftRows, setDraftRows] = useState(8);
  const [draftColumns, setDraftColumns] = useState(8);
  const [newFloor, setNewFloor] = useState('');
  const [newRows, setNewRows] = useState(8);
  const [newColumns, setNewColumns] = useState(8);
  const [search, setSearch] = useState('');
  const [unassignedCompanyFilter, setUnassignedCompanyFilter] = useState('');
  const [unassignedDepartmentFilter, setUnassignedDepartmentFilter] = useState('');
  const [visibleUnassignedCount, setVisibleUnassignedCount] = useState(40);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const unassignedScrollRef = useRef<HTMLDivElement>(null);
  const mapPanelRef = useRef<HTMLElement>(null);
  const mapViewportRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } })
  );
  const companySeatMaps = useMemo(() => seatMaps.filter(map => map.companyId === companyId), [seatMaps, companyId]);
  const selectedMap = companySeatMaps.find(map => map.id === selectedMapId);
  const seatCellSet = useMemo(() => new Set(selectedMap?.seatCells || []), [selectedMap]);
  const coveredSeatCellSet = useMemo(() => {
    const covered = new Set<string>();
    for (const [seatKey, direction] of Object.entries(selectedMap?.seatSpans || {})) {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      if (!position) continue;
      const row = Number(position[1]);
      const column = Number(position[2]);
      covered.add(direction === 'horizontal' ? `${row}-${column + 1}` : `${row + 1}-${column}`);
    }
    return covered;
  }, [selectedMap]);
  const draftCoveredSeatCellSet = useMemo(() => {
    const covered = new Set<string>();
    for (const [seatKey, direction] of Object.entries(draftSeatSpans)) {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      if (!position) continue;
      const row = Number(position[1]);
      const column = Number(position[2]);
      covered.add(direction === 'horizontal' ? `${row}-${column + 1}` : `${row + 1}-${column}`);
    }
    return covered;
  }, [draftSeatSpans]);
  const activeMapLabels = layoutEditing ? draftMapLabels : selectedMap?.mapLabels || [];
  const labeledCellSet = useMemo(() => {
    const cells = new Set<string>();
    for (const label of activeMapLabels) {
      for (let row = label.row; row < label.row + label.rows; row += 1) {
        for (let column = label.column; column < label.column + label.columns; column += 1) {
          cells.add(`${row}-${column}`);
        }
      }
    }
    return cells;
  }, [activeMapLabels]);
  const companyNames = useMemo(() => new Map(companies.map(company => [company.id, company.shortName || company.name])), [companies]);
  const usersById = useMemo(() => new Map(users.map(user => [user.id, user])), [users]);
  const selectedEmployee = usersById.get(selectedEmployeeId);
  const selectedEmployeeDevices = selectedEmployee ? [
    ...laptops.filter(item => item.status === 'IN_USE' && item.assignedUserId === selectedEmployee.id)
      .map(item => ({ id: item.id, type: t('asset.type.laptop'), name: [item.brandName, item.model].filter(Boolean).join(' '), reference: item.serialNumber })),
    ...pcs.filter(item => item.status === 'IN_USE' && item.assignedUserId === selectedEmployee.id)
      .map(item => ({ id: item.id, type: t('asset.type.pc'), name: item.type, reference: item.pcNumber })),
    ...monitors.filter(item => item.status === 'IN_USE' && item.assignedUserId === selectedEmployee.id)
      .map(item => ({ id: item.id, type: t('asset.type.monitor'), name: [item.brandName, item.model].filter(Boolean).join(' '), reference: item.monitorNumber }))
  ] : [];
  const assignedUserIds = useMemo(
    () => new Set(seatMaps.flatMap(map => Object.values(map.assignments))),
    [seatMaps]
  );
  const assignedPcIds = useMemo(
    () => new Set(seatMaps.flatMap(map => Object.values(map.pcAssignments || {}))),
    [seatMaps]
  );
  const pcsById = useMemo(() => new Map(pcs.map(pc => [pc.id, pc])), [pcs]);
  const exportSeatMapPdf = () => {
    if (!selectedMap) return;

    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) {
      setError(t('seatMap.pdfPopupBlocked'));
      return;
    }

    const escapeHtml = (value: unknown) => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
    const companyName = companyNames.get(selectedMap.companyId) || '';
    const mapLabels = selectedMap.mapLabels || [];
    const labeledKeys = new Set<string>();
    for (const label of mapLabels) {
      for (let row = label.row; row < label.row + label.rows; row += 1) {
        for (let column = label.column; column < label.column + label.columns; column += 1) {
          labeledKeys.add(`${row}-${column}`);
        }
      }
    }

    const labelHtml = mapLabels
      .filter(label => label.row < selectedMap.rows && label.column < selectedMap.columns)
      .map(label => {
        const rowSpan = Math.min(label.rows, selectedMap.rows - label.row);
        const columnSpan = Math.min(label.columns, selectedMap.columns - label.column);
        return `<div class="map-label" style="grid-row:${label.row + 1}/span ${rowSpan};grid-column:${label.column + 1}/span ${columnSpan}">
          ${escapeHtml(label.text)}
        </div>`;
      })
      .join('');

    const seatHtml: string[] = [];
    for (let row = 0; row < selectedMap.rows; row += 1) {
      for (let column = 0; column < selectedMap.columns; column += 1) {
        const seatKey = `${row}-${column}`;
        if (coveredSeatCellSet.has(seatKey) || labeledKeys.has(seatKey)) continue;
        if (!selectedMap.seatCells.includes(seatKey)) continue;

        const spanDirection = selectedMap.seatSpans?.[seatKey];
        const rowSpan = spanDirection === 'vertical' ? 2 : 1;
        const columnSpan = spanDirection === 'horizontal' ? 2 : 1;
        const user = usersById.get(selectedMap.assignments[seatKey]);
        const pc = pcsById.get(selectedMap.pcAssignments?.[seatKey] || '');
        const typeClass = user ? 'employee' : pc ? 'pc' : 'empty';
        let content = `<span class="seat-number">${row + 1}-${column + 1}</span>`;
        if (user) {
          content = `<strong>${escapeHtml(user.fullName)}</strong><span>${escapeHtml(user.phone || '')}</span>`;
        } else if (pc) {
          content = `<strong>${escapeHtml(pc.sharedName || pc.employeeName || '')}</strong><span>${escapeHtml(pc.pcNumber || '')}</span>`;
        }
        seatHtml.push(`<div class="seat ${typeClass}" style="grid-row:${row + 1}/span ${rowSpan};grid-column:${column + 1}/span ${columnSpan}">
          ${content}
        </div>`);
      }
    }

    const title = escapeHtml(`${companyName ? `${companyName} - ` : ''}${selectedMap.floor}`);
    const summary = `${t('seatMap.occupied')}: ${assignedCount}/${logicalSeatCount}`;
    printWindow.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${title}</title>
          <style>
            @page { size: A3 landscape; margin: 10mm; }
            * { box-sizing: border-box; }
            body { margin: 0; font-family: Arial, "Noto Sans", "Segoe UI", sans-serif; color: #1e293b; }
            .sheet { min-height: 190mm; }
            h1 { margin: 0 0 3mm; font-size: 20px; }
            .summary { margin-bottom: 5mm; color: #475569; font-size: 11px; font-weight: 700; }
            .map {
              display: grid;
              grid-template-columns: repeat(${selectedMap.columns}, minmax(18mm, 1fr));
              grid-auto-rows: 24mm;
              gap: 2mm;
              width: 100%;
              border: 1.5px solid #64748b;
              border-radius: 3mm;
              padding: 3mm;
              background: #fff;
            }
            .seat, .map-label {
              display: flex;
              align-items: center;
              justify-content: center;
              border: 1px solid #94a3b8;
              border-radius: 2mm;
              text-align: center;
              overflow: hidden;
              padding: 2mm;
              break-inside: avoid;
            }
            .seat { flex-direction: column; gap: 1mm; font-size: 10px; line-height: 1.25; }
            .seat strong { max-width: 100%; overflow-wrap: anywhere; }
            .seat span { max-width: 100%; overflow-wrap: anywhere; }
            .seat.employee { border-color: #93c5fd; background: #dbeafe; color: #1e3a8a; }
            .seat.pc { border-color: #86efac; background: #dcfce7; color: #166534; }
            .seat.empty { border-style: dashed; background: #fff; color: #94a3b8; }
            .seat-number { font-size: 9px; }
            .map-label { border: 0; background: #e2e8f0; color: #334155; font-weight: 800; font-size: 12px; }
            @media print {
              .sheet { page-break-after: avoid; }
            }
          </style>
        </head>
        <body>
          <div class="sheet">
            <h1>${title}</h1>
            <div class="summary">${escapeHtml(summary)}</div>
            <div class="map">
              ${labelHtml}
              ${seatHtml.join('')}
            </div>
          </div>
        </body>
      </html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => {
      window.setTimeout(() => printWindow.print(), 150);
    };
  };

  const allUnassignedSharedPcs = useMemo(() => pcs
    .filter(pc => pc.sharedName?.trim() && pc.status !== 'DISPOSED' && !assignedPcIds.has(pc.id)
      && (!pc.companyId || !selectedMap || pc.companyId === selectedMap.companyId))
    .sort((a, b) => (a.sharedName || '').localeCompare(b.sharedName || '')), [pcs, assignedPcIds, selectedMap]);
  const isSeatOccupied = (seatKey: string) => Boolean(selectedMap?.assignments[seatKey] || selectedMap?.pcAssignments?.[seatKey]);
  const allUnassignedUsers = useMemo(() => users
    .filter(user => user.status === 'ACTIVE' && !assignedUserIds.has(user.id) && (!companyId || user.companyId === companyId))
    .sort((a, b) => a.fullName.localeCompare(b.fullName)), [users, assignedUserIds, companyId]);
  const unassignedDepartments = useMemo(() => [...new Set<string>(allUnassignedUsers
    .filter(user => !unassignedCompanyFilter || user.companyId === unassignedCompanyFilter)
    .map(user => user.department?.trim())
    .concat(allUnassignedSharedPcs
      .filter(pc => !unassignedCompanyFilter || pc.companyId === unassignedCompanyFilter)
      .map(pc => pc.department?.trim()))
    .filter((department): department is string => Boolean(department)))]
    .sort((a, b) => a.localeCompare(b)), [allUnassignedUsers, allUnassignedSharedPcs, unassignedCompanyFilter]);
  const unassignedCompanies = useMemo(() => [...new Set<string>(allUnassignedUsers
    .map(user => user.companyId)
    .concat(allUnassignedSharedPcs.map(pc => pc.companyId))
    .filter((id): id is string => Boolean(id)))]
    .sort((a, b) => (companyNames.get(a) || '').localeCompare(companyNames.get(b) || '')), [allUnassignedUsers, allUnassignedSharedPcs, companyNames]);
  const unassignedUsers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return allUnassignedUsers
      .filter(user => !unassignedCompanyFilter || user.companyId === unassignedCompanyFilter)
      .filter(user => !unassignedDepartmentFilter || user.department?.trim() === unassignedDepartmentFilter)
      .filter(user => !query || [user.fullName, user.employeeId, user.department, user.email]
        .some(value => value?.toLocaleLowerCase().includes(query)))
  }, [allUnassignedUsers, search, unassignedCompanyFilter, unassignedDepartmentFilter]);
  const unassignedSharedPcs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return allUnassignedSharedPcs
      .filter(pc => !unassignedCompanyFilter || pc.companyId === unassignedCompanyFilter)
      .filter(pc => !unassignedDepartmentFilter || pc.department?.trim() === unassignedDepartmentFilter)
      .filter(pc => !query || [pc.sharedName, pc.pcNumber, pc.department, pc.type]
        .some(value => value?.toLocaleLowerCase().includes(query)));
  }, [allUnassignedSharedPcs, search, unassignedCompanyFilter, unassignedDepartmentFilter]);
  const visibleUnassignedUsers = unassignedUsers.slice(0, visibleUnassignedCount);
  const seatSearchResults = useMemo(() => {
    const query = seatSearch.trim().toLocaleLowerCase();
    if (!query) return [];
    return seatMaps.flatMap(map => Object.entries(map.assignments).flatMap(([seatKey, userId]) => {
      const user = usersById.get(userId);
      if (!user) return [];
      return matchesSeatSearch(user, query) ? [{ user, map, seatKey }] : [];
    })).slice(0, 8);
  }, [seatSearch, seatMaps, usersById]);

  const matchingSeatUserIds = useMemo(() => {
    const query = seatSearch.trim().toLocaleLowerCase();
    if (!query || !selectedMap) return new Set<string>();
    return new Set(Object.values(selectedMap.assignments).filter(userId => {
      const user = usersById.get(userId);
      return user ? matchesSeatSearch(user, query) : false;
    }));
  }, [seatSearch, selectedMap, usersById]);

  const goToSearchResult = (result: { user: UserEmployee; map: SeatMap }) => {
    setCompanyId(result.map.companyId);
    setSelectedMapId(result.map.id);
    setHighlightUserId(result.user.id);
    setSeatSearch('');
  };

  useEffect(() => {
    if (!highlightUserId) return;
    const frame = window.requestAnimationFrame(() => {
      const viewport = mapViewportRef.current;
      if (!viewport) return;
      let seat: HTMLElement | undefined;
      viewport.querySelectorAll<HTMLElement>('[data-seat-map-employee-id]').forEach(element => {
        if (element.dataset.seatMapEmployeeId === highlightUserId) seat = element;
      });
      if (!seat) return;
      const viewportBounds = viewport.getBoundingClientRect();
      const seatBounds = seat.getBoundingClientRect();
      viewport.scrollTo({
        left: viewport.scrollLeft + seatBounds.left - viewportBounds.left - (viewport.clientWidth - seatBounds.width) / 2,
        top: viewport.scrollTop + seatBounds.top - viewportBounds.top - (viewport.clientHeight - seatBounds.height) / 2,
        behavior: 'smooth'
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [highlightUserId, selectedMapId]);

  const activeDragPc = activeDragId?.startsWith('pc:')
    ? pcsById.get(activeDragId.slice('pc:'.length))
    : activeDragId?.startsWith('seat:')
      ? pcsById.get(selectedMap?.pcAssignments?.[activeDragId.slice('seat:'.length)] || '')
      : undefined;
  const activeDragUser = activeDragId?.startsWith('employee:')
    ? usersById.get(activeDragId.slice('employee:'.length))
    : activeDragId?.startsWith('seat:')
      ? usersById.get(selectedMap?.assignments[activeDragId.slice('seat:'.length)] || '')
      : undefined;

  useEffect(() => {
    if (!activeCompanies.length) {
      setCompanyId('');
      return;
    }
    if (!activeCompanies.some(company => company.id === companyId)) {
      setCompanyId(activeCompanies[0].id);
    }
  }, [activeCompanies, companyId]);

  useEffect(() => {
    let cancelled = false;
    setLoadingMaps(true);
    setError('');
    api.getSeatMaps()
      .then(maps => {
        if (!cancelled) setSeatMaps(maps);
      })
      .catch(loadError => {
        if (cancelled) return;
        setSeatMaps([]);
        setError(loadError.message || t('seatMap.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadingMaps(false);
      });
    return () => { cancelled = true; };
  }, [t]);

  useEffect(() => {
    if (!companyId) {
      setSelectedMapId('');
      return;
    }
    setSelectedMapId(current =>
      companySeatMaps.some(map => map.id === current) ? current : companySeatMaps[0]?.id || ''
    );
  }, [companyId, companySeatMaps]);

  useEffect(() => {
    setLayoutEditing(false);
    setSelectedEmployeeId('');
    setDraftSeatCells(selectedMap?.seatCells || []);
    setDraftSeatSpans(selectedMap?.seatSpans || {});
    setDraftMapLabels(selectedMap?.mapLabels || []);
    setLayoutTool('seat');
    setMergeAnchor(null);
    setLabelAnchor(null);
    setPendingLabelArea(null);
    setEditingMapLabelId(null);
    setLabelText('');
    setDraftFloor(selectedMap?.floor || '');
    setDraftRows(selectedMap?.rows || 8);
    setDraftColumns(selectedMap?.columns || 8);
  }, [
    selectedMapId,
    selectedMap?.seatCells,
    selectedMap?.seatSpans,
    selectedMap?.mapLabels,
    selectedMap?.floor,
    selectedMap?.rows,
    selectedMap?.columns
  ]);

  useEffect(() => {
    if (!selectedEmployeeId) return;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const closeWhenPointerMovesAway = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      const hoveredEmployeeId = event.target.closest('[data-seat-map-employee-id]')?.getAttribute('data-seat-map-employee-id');
      const insideEmployeeInfo = event.target.closest('[data-seat-map-employee-info]');
      if (hoveredEmployeeId === selectedEmployeeId || insideEmployeeInfo) {
        if (closeTimer) clearTimeout(closeTimer);
        closeTimer = undefined;
      } else if (!closeTimer) {
        closeTimer = setTimeout(() => setSelectedEmployeeId(''), 350);
      }
    };
    document.addEventListener('pointermove', closeWhenPointerMovesAway);
    return () => {
      document.removeEventListener('pointermove', closeWhenPointerMovesAway);
      if (closeTimer) clearTimeout(closeTimer);
    };
  }, [selectedEmployeeId]);

  const showEmployeeInfo = (userId: string, seatBounds: DOMRect) => {
    const panelWidth = Math.min(320, window.innerWidth - 24);
    let left = seatBounds.right + 8;
    if (left + panelWidth > window.innerWidth - 12) left = seatBounds.left - panelWidth - 8;
    left = Math.max(12, Math.min(left, window.innerWidth - panelWidth - 12));
    setEmployeePopoverPosition({
      left,
      top: Math.max(12, Math.min(seatBounds.top, window.innerHeight - 380))
    });
    setSelectedEmployeeId(userId);
  };

  const saveAssignments = async (
    map: SeatMap,
    assignments: Record<string, string>,
    updates: Partial<Pick<SeatMap, 'floor' | 'rows' | 'columns' | 'seatCells' | 'seatSpans' | 'mapLabels' | 'pcAssignments'>> = {}
  ) => {
    setSaving(true);
    setError('');
    try {
      await api.saveSeatMap({ ...map, pcAssignments: map.pcAssignments || {}, ...updates, assignments });
      setSeatMaps(await api.getSeatMaps());
      return true;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('seatMap.saveFailed'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggleSeatCell = (seatKey: string) => {
    if (isSeatOccupied(seatKey) || labeledCellSet.has(seatKey)) return;
    const spanDirection = draftSeatSpans[seatKey];
    if (spanDirection) {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      if (!position) return;
      const coveredKey = spanDirection === 'horizontal'
        ? `${position[1]}-${Number(position[2]) + 1}`
        : `${Number(position[1]) + 1}-${position[2]}`;
      setDraftSeatCells(current => current.filter(key => key !== seatKey && key !== coveredKey));
      setDraftSeatSpans(current => {
        const next = { ...current };
        delete next[seatKey];
        return next;
      });
      return;
    }
    setDraftSeatCells(current => current.includes(seatKey)
      ? current.filter(key => key !== seatKey)
      : [...current, seatKey]);
  };

  const handleLayoutCellClick = (seatKey: string) => {
    if (layoutTool === 'seat') {
      toggleSeatCell(seatKey);
      return;
    }
    if (layoutTool === 'label') {
      if (!labelAnchor) {
        setLabelAnchor(seatKey);
        setPendingLabelArea(null);
        setEditingMapLabelId(null);
        setLabelText('');
        return;
      }
      const first = labelAnchor.match(/^(\d+)-(\d+)$/);
      const second = seatKey.match(/^(\d+)-(\d+)$/);
      if (!first || !second) return;
      const top = Math.min(Number(first[1]), Number(second[1]));
      const left = Math.min(Number(first[2]), Number(second[2]));
      const bottom = Math.max(Number(first[1]), Number(second[1]));
      const right = Math.max(Number(first[2]), Number(second[2]));
      const area = { row: top, column: left, rows: bottom - top + 1, columns: right - left + 1 };
      const currentLabelCells = new Set<string>();
      for (const label of draftMapLabels) {
        for (let row = label.row; row < label.row + label.rows; row += 1) {
          for (let column = label.column; column < label.column + label.columns; column += 1) {
            currentLabelCells.add(`${row}-${column}`);
          }
        }
      }
      const hasSeat = Array.from({ length: area.rows * area.columns }, (_, index) => {
        const row = area.row + Math.floor(index / area.columns);
        const column = area.column + index % area.columns;
        const cellKey = `${row}-${column}`;
        return draftSeatCells.includes(cellKey)
          || isSeatOccupied(cellKey)
          || currentLabelCells.has(cellKey);
      }).some(Boolean);
      if (hasSeat) {
        setError(t('seatMap.labelOverSeat'));
        setLabelAnchor(null);
        return;
      }
      setPendingLabelArea(area);
      setEditingMapLabelId(null);
      setLabelText('');
      setLabelAnchor(null);
      setError('');
      return;
    }
    if (layoutTool === 'unmerge') {
      const direction = draftSeatSpans[seatKey];
      if (!direction) return;
      setDraftSeatSpans(current => {
        const next = { ...current };
        delete next[seatKey];
        return next;
      });
      return;
    }
    if (!mergeAnchor) {
      setMergeAnchor(seatKey);
      return;
    }
    if (mergeAnchor === seatKey) {
      setMergeAnchor(null);
      return;
    }
    const first = mergeAnchor.match(/^(\d+)-(\d+)$/);
    const second = seatKey.match(/^(\d+)-(\d+)$/);
    if (!first || !second) return;
    const firstRow = Number(first[1]);
    const firstColumn = Number(first[2]);
    const secondRow = Number(second[1]);
    const secondColumn = Number(second[2]);
    const rowDistance = Math.abs(firstRow - secondRow);
    const columnDistance = Math.abs(firstColumn - secondColumn);
    if (rowDistance + columnDistance !== 1) {
      setMergeAnchor(seatKey);
      return;
    }
    const direction = rowDistance === 0 ? 'horizontal' : 'vertical';
    const anchorRow = Math.min(firstRow, secondRow);
    const anchorColumn = Math.min(firstColumn, secondColumn);
    const anchorKey = `${anchorRow}-${anchorColumn}`;
    const secondCellKey = direction === 'horizontal'
      ? `${anchorRow}-${anchorColumn + 1}`
      : `${anchorRow + 1}-${anchorColumn}`;
    const covered = new Set<string>();
    for (const [key, spanDirection] of Object.entries(draftSeatSpans)) {
      const position = key.match(/^(\d+)-(\d+)$/);
      if (!position) continue;
      const row = Number(position[1]);
      const column = Number(position[2]);
      covered.add(key);
      covered.add(spanDirection === 'horizontal' ? `${row}-${column + 1}` : `${row + 1}-${column}`);
    }
    if (
      covered.has(anchorKey)
      || covered.has(secondCellKey)
      || labeledCellSet.has(anchorKey)
      || labeledCellSet.has(secondCellKey)
      || isSeatOccupied(anchorKey)
      || isSeatOccupied(secondCellKey)
    ) {
      setError(t('seatMap.mergeOccupied'));
      setMergeAnchor(null);
      return;
    }
    setError('');
    setDraftSeatCells(current => [...new Set([...current.filter(key => key !== anchorKey && key !== secondCellKey), anchorKey, secondCellKey])]);
    setDraftSeatSpans(current => ({ ...current, [anchorKey]: direction }));
    setMergeAnchor(null);
  };

  const selectMapLabel = (label: SeatMapLabel) => {
    if (layoutTool !== 'label') return;
    setLabelAnchor(null);
    setPendingLabelArea({
      row: label.row,
      column: label.column,
      rows: label.rows,
      columns: label.columns
    });
    setEditingMapLabelId(label.id);
    setLabelText(label.text);
    setError('');
  };

  const saveMapLabel = () => {
    const text = labelText.trim();
    if (!pendingLabelArea || !text || text.length > 120) {
      setError(t('seatMap.labelInvalid'));
      return;
    }
    const nextLabel: SeatMapLabel = {
      id: editingMapLabelId || createMapLabelId(),
      ...pendingLabelArea,
      text
    };
    setDraftMapLabels(current => editingMapLabelId
      ? current.map(label => label.id === editingMapLabelId ? nextLabel : label)
      : [...current, nextLabel]);
    setPendingLabelArea(null);
    setEditingMapLabelId(null);
    setLabelText('');
    setError('');
  };

  const deleteMapLabel = () => {
    if (!editingMapLabelId) return;
    setDraftMapLabels(current => current.filter(label => label.id !== editingMapLabelId));
    setPendingLabelArea(null);
    setEditingMapLabelId(null);
    setLabelText('');
  };

  const removeMapLabel = (labelId: string) => {
    setDraftMapLabels(current => current.filter(label => label.id !== labelId));
    if (editingMapLabelId === labelId) {
      setPendingLabelArea(null);
      setEditingMapLabelId(null);
      setLabelText('');
    }
  };

  const clearLabelDraft = () => {
    setLabelAnchor(null);
    setPendingLabelArea(null);
    setEditingMapLabelId(null);
    setLabelText('');
  };

  const saveLayout = async () => {
    if (!selectedMap || saving) return;
    if (pendingLabelArea || labelAnchor) {
      setError(t('seatMap.finishLabel'));
      return;
    }
    const floor = draftFloor.trim();
    if (!floor || floor.length > 80 || !Number.isInteger(draftRows) || draftRows < 1 || draftRows > 50
      || !Number.isInteger(draftColumns) || draftColumns < 1 || draftColumns > 50) {
      setError(t('seatMap.layoutInvalid'));
      return;
    }
    if (companySeatMaps.some(map => map.id !== selectedMap.id && map.floor.toLocaleLowerCase() === floor.toLocaleLowerCase())) {
      setError(t('seatMap.floorExists'));
      return;
    }
    const assignedOutsideGrid = [...Object.keys(selectedMap.assignments), ...Object.keys(selectedMap.pcAssignments || {})].some(seatKey => {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      return !position || Number(position[1]) >= draftRows || Number(position[2]) >= draftColumns;
    });
    if (assignedOutsideGrid) {
      setError(t('seatMap.assignedOutsideGrid'));
      return;
    }
    const spansOutsideGrid = Object.entries(draftSeatSpans).some(([seatKey, direction]) => {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      if (!position) return true;
      return direction === 'horizontal'
        ? Number(position[1]) >= draftRows || Number(position[2]) + 1 >= draftColumns
        : Number(position[1]) + 1 >= draftRows || Number(position[2]) >= draftColumns;
    });
    if (spansOutsideGrid) {
      setError(t('seatMap.spanOutsideGrid'));
      return;
    }
    const labelsOutsideGrid = draftMapLabels.some(label =>
      label.row + label.rows > draftRows || label.column + label.columns > draftColumns
    );
    if (labelsOutsideGrid) {
      setError(t('seatMap.labelOutsideGrid'));
      return;
    }

    const seatCells = draftSeatCells.filter(seatKey => {
      const position = seatKey.match(/^(\d+)-(\d+)$/);
      return position && Number(position[1]) < draftRows && Number(position[2]) < draftColumns;
    });
    if (await saveAssignments(selectedMap, selectedMap.assignments, {
      floor,
      rows: draftRows,
      columns: draftColumns,
      seatCells,
      seatSpans: draftSeatSpans,
      mapLabels: draftMapLabels
    })) {
      setLayoutEditing(false);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragId(null);
    if (!isEditMode || !selectedMap || !event.over || saving) return;
    const activeId = String(event.active.id);
    const overId = String(event.over.id);
    const assignments = { ...selectedMap.assignments };
    const pcAssignments = { ...(selectedMap.pcAssignments || {}) };

    if (activeId.startsWith('seat:')) {
      const sourceKey = activeId.slice('seat:'.length);
      const sourceUserId = assignments[sourceKey];
      const sourcePcId = pcAssignments[sourceKey];
      if (!sourceUserId && !sourcePcId) return;
      if (overId === 'unassigned' || overId.startsWith('employee:') || overId.startsWith('pc:')) {
        delete assignments[sourceKey];
        delete pcAssignments[sourceKey];
      } else if (overId.startsWith('seat:')) {
        const targetKey = overId.slice('seat:'.length);
        if (targetKey === sourceKey) return;
        const targetUserId = assignments[targetKey];
        const targetPcId = pcAssignments[targetKey];
        delete assignments[sourceKey];
        delete pcAssignments[sourceKey];
        delete assignments[targetKey];
        delete pcAssignments[targetKey];
        if (sourceUserId) assignments[targetKey] = sourceUserId;
        if (sourcePcId) pcAssignments[targetKey] = sourcePcId;
        if (targetUserId) assignments[sourceKey] = targetUserId;
        if (targetPcId) pcAssignments[sourceKey] = targetPcId;
      } else {
        return;
      }
    } else if (activeId.startsWith('employee:') && overId.startsWith('seat:')) {
      const userId = activeId.slice('employee:'.length);
      const targetKey = overId.slice('seat:'.length);
      if (assignedUserIds.has(userId) || isSeatOccupied(targetKey)) return;
      assignments[targetKey] = userId;
    } else if (activeId.startsWith('pc:') && overId.startsWith('seat:')) {
      const pcId = activeId.slice('pc:'.length);
      const targetKey = overId.slice('seat:'.length);
      if (assignedPcIds.has(pcId) || isSeatOccupied(targetKey)) return;
      pcAssignments[targetKey] = pcId;
    } else {
      return;
    }

    await saveAssignments(selectedMap, assignments, { pcAssignments });
  };

  const createFloor = async (event: React.FormEvent) => {
    event.preventDefault();
    const floor = newFloor.trim();
    if (!companyId || !floor || saving) return;
    const existing = companySeatMaps.find(map => map.floor.toLocaleLowerCase() === floor.toLocaleLowerCase());
    if (existing) {
      setSelectedMapId(existing.id);
      setShowCreateForm(false);
      setNewFloor('');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const map = await api.createSeatMap({
        companyId,
        floor,
        rows: newRows,
        columns: newColumns
      });
      setSeatMaps(current => [...current, map].sort((a, b) =>
        a.companyId.localeCompare(b.companyId) || a.floor.localeCompare(b.floor)
      ));
      setSelectedMapId(map.id);
      setShowCreateForm(false);
      setNewFloor('');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : t('seatMap.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const deleteSelectedMap = async () => {
    if (!selectedMap || saving) return;
    setSaving(true);
    setError('');
    try {
      await api.deleteSeatMap(selectedMap.id);
      setSeatMaps(current => current.filter(map => map.id !== selectedMap.id));
      setSelectedMapId('');
      setLayoutEditing(false);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('seatMap.deleteFailed'));
    } finally {
      setSaving(false);
    }
  };

  const selectedCompany = activeCompanies.find(company => company.id === companyId);
  const logicalSeatKeys = (selectedMap?.seatCells || []).filter(seatKey => !coveredSeatCellSet.has(seatKey));
  const assignedCount = logicalSeatKeys.filter(seatKey => selectedMap?.assignments[seatKey]).length;
  const logicalSeatCount = logicalSeatKeys.length;
  const gridRows = layoutEditing ? Math.min(50, Math.max(1, draftRows || 1)) : selectedMap?.rows || 1;
  const gridColumns = layoutEditing ? Math.min(50, Math.max(1, draftColumns || 1)) : selectedMap?.columns || 1;

  useEffect(() => {
    setVisibleUnassignedCount(40);
    if (unassignedScrollRef.current) unassignedScrollRef.current.scrollTop = 0;
  }, [search, unassignedCompanyFilter, unassignedDepartmentFilter]);

  const loadMoreUnassignedOnScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (element.scrollTop + element.clientHeight >= element.scrollHeight - 80) {
      setVisibleUnassignedCount(current => Math.min(current + 40, unassignedUsers.length));
    }
  };

  useEffect(() => {
    if (!isSettingsMenuOpen) return;
    const closeMenuOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !settingsMenuRef.current?.contains(event.target)) {
        setIsSettingsMenuOpen(false);
      }
    };
    const closeMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSettingsMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeMenuOnOutsideClick);
    document.addEventListener('keydown', closeMenuOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeMenuOnOutsideClick);
      document.removeEventListener('keydown', closeMenuOnEscape);
    };
  }, [isSettingsMenuOpen]);

  const toggleEditMode = () => {
    if (isEditMode) {
      setLayoutEditing(false);
      setShowUnassigned(false);
      setShowCreateForm(false);
      setConfirmDeleteMap(false);
      setActiveDragId(null);
    }
    setIsEditMode(current => !current);
    setIsSettingsMenuOpen(false);
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === mapPanelRef.current);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    if (!selectedMapId) return;
    setZoom(1);
    if (mapViewportRef.current) {
      mapViewportRef.current.scrollTo({ left: 0, top: 0 });
    }
  }, [selectedMapId]);

  useEffect(() => {
    const handlePanMove = (event: MouseEvent) => {
      if (!panStartRef.current || !mapViewportRef.current) return;
      mapViewportRef.current.scrollLeft = panStartRef.current.scrollLeft - (event.clientX - panStartRef.current.x);
      mapViewportRef.current.scrollTop = panStartRef.current.scrollTop - (event.clientY - panStartRef.current.y);
    };
    const handlePanEnd = () => {
      if (!panStartRef.current) return;
      panStartRef.current = null;
      setIsPanning(false);
    };
    window.addEventListener('mousemove', handlePanMove);
    window.addEventListener('mouseup', handlePanEnd);
    return () => {
      window.removeEventListener('mousemove', handlePanMove);
      window.removeEventListener('mouseup', handlePanEnd);
    };
  }, []);

  const handleMapWheel = useCallback((event: WheelEvent) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom(current => Math.min(2, Math.max(0.5, Math.round((current + (event.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10)));
  }, []);

  const setMapViewportRef = useCallback((viewport: HTMLDivElement | null) => {
    const previousViewport = mapViewportRef.current;
    if (previousViewport) {
      previousViewport.removeEventListener('wheel', handleMapWheel);
    }
    mapViewportRef.current = viewport;
    if (!viewport) return;
    viewport.addEventListener('wheel', handleMapWheel, { passive: false });
  }, [handleMapWheel]);

  const startMapPan = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 2 || !mapViewportRef.current) return;
    event.preventDefault();
    panStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      scrollLeft: mapViewportRef.current.scrollLeft,
      scrollTop: mapViewportRef.current.scrollTop
    };
    setIsPanning(true);
  };

  const toggleMapFullscreen = async () => {
    if (!mapPanelRef.current) return;
    try {
      if (document.fullscreenElement === mapPanelRef.current) {
        await document.exitFullscreen();
      } else {
        await mapPanelRef.current.requestFullscreen();
      }
    } catch (fullscreenError) {
      setError(fullscreenError instanceof Error ? fullscreenError.message : t('seatMap.fullscreenFailed'));
    }
  };

  const unassignedPanel = isEditMode && showUnassigned ? (
    <aside className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${isFullscreen ? 'flex w-[300px] shrink-0 flex-col' : ''}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Users className="h-4 w-4 text-slate-500" /> {t('seatMap.unassigned')}
          </h2>
          <p className="mt-1 text-xs text-slate-500">{t('seatMap.dragUnassignHint')}</p>
        </div>
        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">{unassignedUsers.length}</span>
      </div>
      <label className="relative mb-3 block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder={t('seatMap.searchEmployees')}
          className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
        />
      </label>
      <div className="mb-3 grid gap-2">
        <label className="block">
          <span className="sr-only">{t('seatMap.filterCompany')}</span>
          <select
            value={unassignedCompanyFilter}
            onChange={event => {
              setUnassignedCompanyFilter(event.target.value);
              setUnassignedDepartmentFilter('');
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          >
            <option value="">{t('seatMap.allCompanies')}</option>
            {unassignedCompanies.map(id => (
              <option key={id} value={id}>{companyNames.get(id) || id}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">{t('seatMap.filterDepartment')}</span>
          <select
            value={unassignedDepartmentFilter}
            onChange={event => setUnassignedDepartmentFilter(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
          >
            <option value="">{t('seatMap.allDepartments')}</option>
            {unassignedDepartments.map(department => (
              <option key={department} value={department}>{department}</option>
            ))}
          </select>
        </label>
      </div>
      <UnassignedDropZone
        label={t('seatMap.unassigned')}
        onScroll={loadMoreUnassignedOnScroll}
        scrollRef={unassignedScrollRef}
      >
        {unassignedUsers.length ? (
          <div className="space-y-2">
            {visibleUnassignedUsers.map(user => (
              <DragEmployee
                key={user.id}
                user={user}
                companyName={user.companyId ? companyNames.get(user.companyId) : undefined}
                disabled={layoutEditing}
              />
            ))}
          </div>
        ) : (
          <p className="py-7 text-center text-xs text-slate-400">
            {allUnassignedUsers.length ? t('seatMap.noSearchResults') : t('seatMap.allAssigned')}
          </p>
        )}
        {allUnassignedSharedPcs.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
            <h3 className="text-xs font-bold text-slate-700">{t('seatMap.sharedPcs')} ({unassignedSharedPcs.length})</h3>
            {unassignedSharedPcs.length ? (
              unassignedSharedPcs.map(pc => <DragPc key={pc.id} pc={pc} disabled={layoutEditing} />)
            ) : (
              <p className="py-3 text-center text-xs text-slate-400">{t('seatMap.noSearchResults')}</p>
            )}
          </div>
        )}
      </UnassignedDropZone>
      {saving && <p className="mt-3 flex items-center gap-2 text-xs font-medium text-blue-600"><LoaderCircle className="h-4 w-4 animate-spin" />{t('seatMap.saving')}</p>}
    </aside>
  ) : null;

  const seatSearchControl = (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={seatSearch}
        onChange={event => {
          setHighlightUserId('');
          setSeatSearch(event.target.value);
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' && seatSearchResults[0]) goToSearchResult(seatSearchResults[0]);
          if (event.key === 'Escape') {
            setHighlightUserId('');
            setSeatSearch('');
          }
        }}
        placeholder={t('seatMap.searchSeated')}
        aria-label={t('seatMap.searchSeated')}
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      {seatSearch.trim() && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {seatSearchResults.length ? seatSearchResults.map(result => (
            <li key={`${result.map.id}-${result.seatKey}`}>
              <button
                type="button"
                onClick={() => goToSearchResult(result)}
                className="w-full rounded-lg px-3 py-2 text-left hover:bg-blue-50"
              >
                <span className="block truncate text-xs font-bold text-slate-800">{result.user.fullName}</span>
                <span className="block truncate text-[11px] text-slate-500">
                  {[result.user.phone, `${companyNames.get(result.map.companyId) || ''} · ${result.map.floor}`].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          )) : <li className="px-3 py-2 text-xs text-slate-400">{t('seatMap.noSearchResults')}</li>}
        </ul>
      )}
    </div>
  );

  return (
    <DndContext
      sensors={sensors}
      onDragStart={event => setActiveDragId(String(event.active.id))}
      onDragCancel={() => setActiveDragId(null)}
      onDragEnd={handleDragEnd}
    >
      <div className="space-y-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{t('seatMap.title')}</h1>
            <p className="mt-1 text-sm text-slate-500">{t('seatMap.description')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!isFullscreen && seatSearchControl}
            {selectedMap && (
              <button
                id="btn-export-seat-map-pdf"
                type="button"
                onClick={exportSeatMapPdf}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileDown className="h-4 w-4" />
                {t('seatMap.exportPdf')}
              </button>
            )}
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-600">
              {t('seatMap.occupied')}: <span className="text-blue-700">{assignedCount}</span> / {logicalSeatCount}
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-600">
              {t('seatMap.unassigned')}: <span className="text-amber-700">{users.filter(user => user.status === 'ACTIVE' && !assignedUserIds.has(user.id)).length}</span>
            </span>
            {canEdit && <div className="relative" ref={settingsMenuRef}>
              <button
                type="button"
                aria-expanded={isSettingsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsSettingsMenuOpen(open => !open)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${
                  isSettingsMenuOpen || isEditMode
                    ? 'bg-slate-100 text-slate-800 ring-1 ring-slate-200'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                <Settings className="h-4 w-4" />{t('mailing.settings')}
              </button>
              {isSettingsMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-40 mt-2 min-w-40 space-y-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <button
                    role="menuitem"
                    disabled={saving}
                    onClick={toggleEditMode}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Pencil className="h-4 w-4" />{isEditMode ? t('mailing.doneShort') : t('mailing.editShort')}
                  </button>
                  {isEditMode && selectedMap && (
                    <button
                      role="menuitem"
                      disabled={saving}
                      onClick={() => {
                        setConfirmDeleteMap(true);
                        setIsSettingsMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />{t('seatMap.deleteFloor')}
                    </button>
                  )}
                </div>
              )}
            </div>}
          </div>
        </header>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className={`grid gap-3 ${isEditMode ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]' : 'sm:grid-cols-2'} sm:items-end`}>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <MapPin className="h-4 w-4" /> {t('seatMap.floor')}
              </label>
              <div className="flex gap-2">
                <select
                  value={selectedMapId}
                  onChange={event => setSelectedMapId(event.target.value)}
                  disabled={!companySeatMaps.length || saving}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                >
                  {!companySeatMaps.length && <option value="">{t('seatMap.noFloors')}</option>}
                  {companySeatMaps.map(map => <option key={map.id} value={map.id}>{map.floor}</option>)}
                </select>
              </div>
            </div>

            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <Building2 className="h-4 w-4" /> {t('seatMap.company')}
              </span>
              <select
                value={companyId}
                onChange={event => setCompanyId(event.target.value)}
                disabled={!activeCompanies.length || saving}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              >
                {activeCompanies.length === 0 && <option value="">{t('seatMap.noCompanies')}</option>}
                {activeCompanies.map(company => (
                  <option key={company.id} value={company.id}>{company.shortName || company.name}</option>
                ))}
              </select>
            </label>

            {isEditMode && <button
              type="button"
              onClick={() => setShowCreateForm(value => !value)}
              disabled={!companyId || saving}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {t('seatMap.addFloor')}
            </button>}
          </div>

          {isEditMode && showCreateForm && (
            <form onSubmit={createFloor} className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_120px_120px_auto] sm:items-end">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.floorName')}</span>
                <input
                  autoFocus
                  required
                  maxLength={80}
                  value={newFloor}
                  onChange={event => setNewFloor(event.target.value)}
                  placeholder={t('seatMap.floorPlaceholder')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.rows')}</span>
                <input type="number" min={1} max={50} value={newRows} onChange={event => setNewRows(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.columns')}</span>
                <input type="number" min={1} max={50} value={newColumns} onChange={event => setNewColumns(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
              </label>
              <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {t('seatMap.createFloor')}
              </button>
            </form>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
        </section>

        {loadingMaps ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <LoaderCircle className="h-5 w-5 animate-spin text-blue-600" /> {t('seatMap.loading')}
          </div>
        ) : !selectedCompany ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center text-sm text-slate-500">{t('seatMap.noCompanies')}</div>
        ) : !selectedMap ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-16 text-center">
            <Armchair className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">{t('seatMap.noFloors')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('seatMap.createFloorHint')}</p>
          </div>
        ) : (
          <div className={`grid gap-5 ${isEditMode && showUnassigned ? 'xl:grid-cols-[minmax(0,1fr)_300px]' : 'grid-cols-1'}`}>
            <section
              ref={mapPanelRef}
              className={`min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${
                isFullscreen ? 'flex h-screen w-screen flex-col overflow-hidden rounded-none' : ''
              }`}
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-800">{selectedCompany.shortName || selectedCompany.name} · {selectedMap.floor}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {layoutEditing ? t('seatMap.layoutHint') : isEditMode ? t('seatMap.dragHint') : ''}
                    {!layoutEditing && `${isEditMode ? ' ' : ''}${t('seatMap.panZoomHint')}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isFullscreen && seatSearchControl}
                  {isEditMode && <button
                    type="button"
                    onClick={() => setShowUnassigned(current => !current)}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {showUnassigned ? t('seatMap.hideEmployeeList') : t('seatMap.addToSeat')}
                    {!showUnassigned && <span className="rounded-full bg-white px-1.5 py-0.5">{allUnassignedUsers.length}</span>}
                  </button>}
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => setZoom(current => Math.max(0.5, Math.round((current - 0.1) * 10) / 10))}
                      disabled={zoom <= 0.5}
                      aria-label={t('seatMap.zoomOut')}
                      title={t('seatMap.zoomOut')}
                      className="rounded p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      title={t('seatMap.resetZoom')}
                      className="min-w-12 rounded px-1 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white"
                    >
                      {Math.round(zoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(current => Math.min(2, Math.round((current + 0.1) * 10) / 10))}
                      disabled={zoom >= 2}
                      aria-label={t('seatMap.zoomIn')}
                      title={t('seatMap.zoomIn')}
                      className="rounded p-1.5 text-slate-600 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      aria-label={t('seatMap.resetZoom')}
                      title={t('seatMap.resetZoom')}
                      className="rounded p-1.5 text-slate-600 hover:bg-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={toggleMapFullscreen}
                    aria-label={isFullscreen ? t('seatMap.exitFullscreen') : t('seatMap.fullscreen')}
                    title={isFullscreen ? t('seatMap.exitFullscreen') : t('seatMap.fullscreen')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700"
                  >
                    {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                    <span className="hidden sm:inline">{isFullscreen ? t('seatMap.exitFullscreen') : t('seatMap.fullscreen')}</span>
                  </button>
                  {layoutEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setLayoutEditing(false);
                          setDraftSeatCells(selectedMap.seatCells);
                          setDraftSeatSpans(selectedMap.seatSpans || {});
                          setDraftMapLabels(selectedMap.mapLabels || []);
                          setLayoutTool('seat');
                          setMergeAnchor(null);
                          clearLabelDraft();
                          setDraftFloor(selectedMap.floor);
                          setDraftRows(selectedMap.rows);
                          setDraftColumns(selectedMap.columns);
                        }}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" /> {t('seatMap.cancelLayout')}
                      </button>
                      <button
                        type="button"
                        onClick={saveLayout}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        {t('seatMap.saveLayout')}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                        {assignedCount} / {logicalSeatCount} {t('seatMap.seats')}
                      </span>
                      {isEditMode && <button
                        type="button"
                        onClick={() => {
                          setDraftSeatCells(selectedMap.seatCells);
                          setDraftSeatSpans(selectedMap.seatSpans || {});
                          setDraftMapLabels(selectedMap.mapLabels || []);
                          setLayoutTool('seat');
                          setMergeAnchor(null);
                          clearLabelDraft();
                          setDraftFloor(selectedMap.floor);
                          setDraftRows(selectedMap.rows);
                          setDraftColumns(selectedMap.columns);
                          setError('');
                          setLayoutEditing(true);
                        }}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> {t('seatMap.editLayout')}
                      </button>}
                    </>
                  )}
                </div>
              </div>
              {layoutEditing && (
                <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_120px_120px]">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.floorName')}</span>
                    <input
                      required
                      maxLength={80}
                      value={draftFloor}
                      onChange={event => setDraftFloor(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.rows')}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={draftRows}
                      onChange={event => setDraftRows(Number(event.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.columns')}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={draftColumns}
                      onChange={event => setDraftColumns(Number(event.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2 sm:col-span-3">
                    <button
                      type="button"
                      onClick={() => {
                        setLayoutTool('seat');
                        setMergeAnchor(null);
                        clearLabelDraft();
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        layoutTool === 'seat'
                          ? 'border-blue-300 bg-blue-50 text-blue-700'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {t('seatMap.seatTool')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLayoutTool('merge');
                        setMergeAnchor(null);
                        clearLabelDraft();
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        layoutTool === 'merge'
                          ? 'border-violet-300 bg-violet-50 text-violet-700'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {t('seatMap.mergeTool')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLayoutTool('unmerge');
                        setMergeAnchor(null);
                        clearLabelDraft();
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        layoutTool === 'unmerge'
                          ? 'border-amber-300 bg-amber-50 text-amber-700'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {t('seatMap.unmergeTool')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLayoutTool('label');
                        setMergeAnchor(null);
                        clearLabelDraft();
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        layoutTool === 'label'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {t('seatMap.labelTool')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLayoutTool('unlabel');
                        setMergeAnchor(null);
                        clearLabelDraft();
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                        layoutTool === 'unlabel'
                          ? 'border-rose-300 bg-rose-50 text-rose-700'
                          : 'border-slate-300 bg-white text-slate-600'
                      }`}
                    >
                      {t('seatMap.unlabelTool')}
                    </button>
                    {layoutTool === 'merge' && (
                      <span className="self-center text-xs text-slate-500">
                        {mergeAnchor ? t('seatMap.mergePickSecond') : t('seatMap.mergePickFirst')}
                      </span>
                    )}
                    {layoutTool === 'label' && (
                      <span className="self-center text-xs text-slate-500">
                        {pendingLabelArea
                          ? t('seatMap.enterLabelName')
                          : labelAnchor
                            ? t('seatMap.labelPickSecond')
                            : t('seatMap.labelPickFirst')}
                      </span>
                    )}
                    {layoutTool === 'unlabel' && (
                      <span className="self-center text-xs text-slate-500">
                        {t('seatMap.unlabelHint')}
                      </span>
                    )}
                  </div>
                  {layoutTool === 'label' && pendingLabelArea && (
                    <div className="flex flex-wrap items-end gap-2 sm:col-span-3">
                      <label className="min-w-[220px] flex-1">
                        <span className="mb-1 block text-xs font-semibold text-slate-600">{t('seatMap.labelText')}</span>
                        <input
                          autoFocus
                          maxLength={120}
                          value={labelText}
                          onChange={event => setLabelText(event.target.value)}
                          placeholder={t('seatMap.labelPlaceholder')}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={saveMapLabel}
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        {editingMapLabelId ? t('seatMap.updateLabel') : t('seatMap.addLabel')}
                      </button>
                      {editingMapLabelId && (
                        <button
                          type="button"
                          onClick={deleteMapLabel}
                          className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          {t('seatMap.deleteLabel')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPendingLabelArea(null);
                          setEditingMapLabelId(null);
                          setLabelText('');
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
                      >
                        {t('seatMap.cancelLabel')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className={isFullscreen ? 'flex min-h-0 flex-1 gap-3' : ''}>
                <div
                  ref={setMapViewportRef}
                  onMouseDown={startMapPan}
                  onContextMenu={event => event.preventDefault()}
                  className={`seat-map-viewport min-h-0 overflow-auto rounded-lg border border-slate-100 bg-slate-50 p-3 ${
                    isFullscreen ? 'flex-1' : 'max-h-[70vh]'
                  } ${isPanning ? 'cursor-grabbing select-none' : 'cursor-grab'}`}
                >
                  <div
                    className="grid w-max gap-2 rounded-lg border-2 border-slate-500 bg-white p-2"
                    style={{ gridTemplateColumns: `repeat(${gridColumns}, 112px)`, zoom }}
                  >
                    {Array.from({ length: gridRows * gridColumns }, (_, index) => {
                      const row = Math.floor(index / gridColumns);
                      const column = index % gridColumns;
                      const seatKey = `${row}-${column}`;
                      if (labeledCellSet.has(seatKey)) return null;
                      const isSeat = layoutEditing
                        ? draftSeatCells.includes(seatKey)
                        : seatCellSet.has(seatKey);
                      const seatSpans = layoutEditing ? draftSeatSpans : selectedMap.seatSpans || {};
                      const spanDirection = seatSpans[seatKey];
                      const isCovered = (layoutEditing ? draftCoveredSeatCellSet : coveredSeatCellSet).has(seatKey);
                      const employee = isSeat ? usersById.get(selectedMap.assignments[seatKey]) : undefined;
                      return (
                        <SeatCell
                          key={seatKey}
                          seatKey={seatKey}
                          row={row}
                          column={column}
                          employee={employee}
                          pc={isSeat && !employee ? pcsById.get(selectedMap.pcAssignments?.[seatKey] || '') : undefined}
                          isSeat={isSeat}
                          highlighted={Boolean(employee && (employee.id === highlightUserId || matchingSeatUserIds.has(employee.id)))}
                          highlightLabel={t('seatMap.searchMatch')}
                          layoutEditing={layoutEditing}
                          dragEnabled={isEditMode}
                          addSeatLabel={t('seatMap.clickToAddSeat')}
                          layoutTool={layoutTool}
                          unmergeSeatLabel={t('seatMap.unmergeSeat')}
                          isMergeSelection={mergeAnchor === seatKey || labelAnchor === seatKey}
                          isCovered={isCovered}
                          spanDirection={spanDirection}
                          onCellClick={handleLayoutCellClick}
                          onSelectEmployee={showEmployeeInfo}
                        />
                      );
                    })}
                    {activeMapLabels.map(label => (
                      <button
                        key={label.id}
                        type="button"
                        onClick={() => layoutTool === 'unlabel' ? removeMapLabel(label.id) : selectMapLabel(label)}
                        disabled={!layoutEditing || (layoutTool !== 'label' && layoutTool !== 'unlabel')}
                        style={{
                          gridRow: `${label.row + 1} / span ${label.rows}`,
                          gridColumn: `${label.column + 1} / span ${label.columns}`,
                          minHeight: `${label.rows * 112 + Math.max(0, label.rows - 1) * 8}px`
                        }}
                        className={`z-10 flex min-w-0 items-center justify-center rounded-xl border-2 border-slate-500 bg-slate-200/90 p-3 text-center text-sm font-bold text-slate-800 shadow-sm whitespace-normal [overflow-wrap:anywhere] ${
                          layoutEditing && layoutTool === 'label'
                            ? 'cursor-pointer hover:border-emerald-500 hover:bg-emerald-50'
                            : layoutEditing && layoutTool === 'unlabel'
                              ? 'cursor-pointer hover:border-rose-500 hover:bg-rose-50'
                              : 'cursor-default'
                        } ${editingMapLabelId === label.id ? 'ring-2 ring-emerald-500 ring-offset-2' : ''}`}
                      >
                        {label.text}
                      </button>
                    ))}
                  </div>
                </div>
                {isFullscreen && unassignedPanel}
              </div>
              {selectedEmployee && (
                <aside
                  data-seat-map-employee-info
                  className="fixed z-[100] w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xl"
                  style={{
                    left: employeePopoverPosition.left,
                    top: employeePopoverPosition.top,
                    maxHeight: `calc(100vh - ${employeePopoverPosition.top + 16}px)`
                  }}
                  aria-label={selectedEmployee.fullName}
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900">{selectedEmployee.fullName}</h2>
                      <p className="mt-0.5 text-xs text-slate-500">{selectedEmployee.employeeId}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEmployeeId('')}
                      aria-label={t('common.close')}
                      className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-2 border-b border-slate-100 pb-3 text-xs">
                    <div className="flex items-center gap-2 text-slate-600">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />{selectedEmployee.phone || '--'}
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-slate-600">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="break-all">{selectedEmployee.email || '--'}</span>
                    </div>
                  </div>
                  <section className="pt-3">
                    <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <LaptopIcon className="h-3.5 w-3.5 text-slate-500" />{t('seatMap.employeeDevices')}
                    </h3>
                    {selectedEmployeeDevices.length ? (
                      <ul className="space-y-1.5">
                        {selectedEmployeeDevices.map(device => (
                          <li key={`${device.type}-${device.id}`} className="rounded-lg bg-slate-50 px-2.5 py-2 text-xs">
                            <span className="font-semibold text-slate-700">{device.type}</span>
                            {device.name && <span className="text-slate-600"> · {device.name}</span>}
                            {device.reference && <span className="block pt-0.5 text-[11px] text-slate-500">{device.reference}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">{t('seatMap.noEmployeeDevices')}</p>
                    )}
                  </section>
                </aside>
              )}
            </section>

            {!isFullscreen && unassignedPanel}
          </div>
        )}
      </div>
      <DragOverlay>
        {activeDragPc && (
          <div className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-xl">
            {activeDragPc.sharedName} <span className="ml-1 font-normal text-slate-500">{activeDragPc.pcNumber}</span>
          </div>
        )}
        {activeDragUser && (
          <div className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow-xl">
            {activeDragUser.fullName} <span className="ml-1 font-normal text-slate-500">{activeDragUser.employeeId}</span>
          </div>
        )}
      </DragOverlay>
      <ConfirmModal
        isOpen={confirmDeleteMap}
        title={t('seatMap.deleteFloor')}
        message={t('seatMap.confirmDeleteFloor').replace('{floor}', selectedMap?.floor || '')}
        confirmLabel={t('seatMap.deleteFloor')}
        onClose={() => setConfirmDeleteMap(false)}
        onConfirm={deleteSelectedMap}
      />
    </DndContext>
  );
};
