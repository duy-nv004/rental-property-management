import { useState, useEffect, useMemo } from 'react';
import { Modal, Alert, Checkbox, Tag, Button, Space, Empty, Typography, message } from 'antd';
import { Lock, Unlock, Building2, DoorOpen, AlertTriangle } from 'lucide-react';
import buildingService from '../../services/buildingService';

const { Text } = Typography;

export default function QuotaSelectionModal({ open, onClose, quotaStatus, onSuccess }) {
  const [selectedBuildingIds, setSelectedBuildingIds] = useState([]);
  const [selectedRoomIds, setSelectedRoomIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const buildings = useMemo(() => quotaStatus?.buildings || [], [quotaStatus]);
  const maxBuildings = quotaStatus?.maxBuildings ?? 1;
  const maxRoomsPerBuilding = quotaStatus?.maxRoomsPerBuilding ?? 5;
  const isLockedSelection = Boolean(quotaStatus?.quotaSelectionLocked);

  useEffect(() => {
    if (!open || !quotaStatus) return;
    const initB = buildings.filter((b) => !b.isPlanLocked).map((b) => b.id);
    const initR = buildings.flatMap((b) => (b.rooms || []).filter((r) => !r.isPlanLocked).map((r) => r.id));
    setSelectedBuildingIds(initB);
    setSelectedRoomIds(initR);
  }, [open, quotaStatus, buildings]);

  const toggleBuilding = (b) => {
    const isCurrentlySelected = selectedBuildingIds.includes(b.id);
    // Nếu đã chốt lựa chọn 1 lần -> không cho bỏ chọn tòa đang hoạt động
    if (isLockedSelection && !b.isPlanLocked && isCurrentlySelected) {
      message.warning('Không thể khóa lại tòa nhà đang hoạt động. Bạn chỉ có thể mở khóa thêm vào slot trống.');
      return;
    }

    if (isCurrentlySelected) {
      setSelectedBuildingIds((prev) => prev.filter((id) => id !== b.id));
      const bRoomIds = new Set((b.rooms || []).map((r) => r.id));
      setSelectedRoomIds((prev) => prev.filter((id) => !bRoomIds.has(id)));
    } else {
      if (maxBuildings !== -1 && selectedBuildingIds.length >= maxBuildings) {
        message.warning(`Gói ${(quotaStatus?.plan || 'free').toUpperCase()} chỉ cho phép giữ tối đa ${maxBuildings} tòa nhà.`);
        return;
      }
      setSelectedBuildingIds((prev) => [...prev, b.id]);
      const bRooms = b.rooms || [];
      if (bRooms.length > 0 && (maxRoomsPerBuilding === -1 || bRooms.length <= maxRoomsPerBuilding)) {
        setSelectedRoomIds((prev) => [...new Set([...prev, ...bRooms.map((r) => r.id)])]);
      }
    }
  };

  const toggleRoom = (b, r) => {
    if (!selectedBuildingIds.includes(b.id)) {
      message.warning('Vui lòng chọn giữ lại tòa nhà trước khi chọn phòng.');
      return;
    }
    const isCurrentlySelected = selectedRoomIds.includes(r.id);
    if (isLockedSelection && !r.isPlanLocked && isCurrentlySelected) {
      message.warning('Không thể khóa lại phòng đang hoạt động. Bạn chỉ có thể mở khóa thêm vào slot trống.');
      return;
    }

    if (isCurrentlySelected) {
      setSelectedRoomIds((prev) => prev.filter((id) => id !== r.id));
    } else {
      const bRoomIds = new Set((b.rooms || []).map((x) => x.id));
      const currentSelectedInB = selectedRoomIds.filter((id) => bRoomIds.has(id)).length;
      if (maxRoomsPerBuilding !== -1 && currentSelectedInB >= maxRoomsPerBuilding) {
        message.warning(`Mỗi tòa nhà chỉ được giữ tối đa ${maxRoomsPerBuilding} phòng.`);
        return;
      }
      setSelectedRoomIds((prev) => [...prev, r.id]);
    }
  };

  const handleSubmit = async () => {
    if (selectedBuildingIds.length === 0 && buildings.length > 0) {
      message.error('Vui lòng chọn ít nhất 1 tòa nhà để giữ lại.');
      return;
    }
    setSubmitting(true);
    try {
      await buildingService.updateQuotaSelection({
        activeBuildingIds: selectedBuildingIds,
        activeRoomIds: selectedRoomIds,
      });
      message.success('Đã cập nhật danh sách tòa nhà & phòng hoạt động!');
      onSuccess?.();
      onClose?.();
    } catch (err) {
      message.error(err?.response?.data?.message || 'Không thể lưu lựa chọn giữ lại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={720}
      destroyOnClose
      title={
        <div className="flex items-center gap-2 text-slate-900">
          <Building2 className="w-5 h-5 text-teal-600" aria-hidden="true" />
          <span>Chọn tòa nhà & phòng giữ lại</span>
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Text type="secondary" className="text-xs">
            Đang chọn: <strong>{selectedBuildingIds.length}</strong> / {maxBuildings === -1 ? '∞' : maxBuildings} tòa nhà
          </Text>
          <Space>
            <Button onClick={onClose}>Hủy</Button>
            <Button
              type="primary"
              loading={submitting}
              onClick={handleSubmit}
              className="bg-teal-600 hover:bg-teal-700"
            >
              Xác nhận giữ lại
            </Button>
          </Space>
        </div>
      }
    >
      <div data-testid="quota-selection-modal" className="space-y-4">
        <Alert
          type={isLockedSelection ? 'info' : 'warning'}
          showIcon
          icon={<AlertTriangle className="w-4 h-4 mt-0.5" aria-hidden="true" />}
          message={
            isLockedSelection
              ? 'Mở khóa thêm vào slot trống'
              : 'Lưu ý: Chỉ được chọn 1 lần duy nhất sau khi hạ gói'
          }
          description={
            isLockedSelection
              ? 'Bạn đã chốt danh sách trước đó. Do vừa xóa bớt tài nguyên, bạn có thể tick chọn thêm tòa nhà/phòng đang bị khóa để lấp vào chỗ trống (không thể khóa lại mục đang hoạt động).'
              : `Gói ${(quotaStatus?.plan || 'free').toUpperCase()} cho phép tối đa ${maxBuildings} tòa nhà và ${maxRoomsPerBuilding} phòng/tòa. Sau khi bấm xác nhận, bạn sẽ không thể hoán đổi qua lại giữa các tòa/phòng trừ khi xóa bớt hoặc nâng cấp gói.`
          }
        />

        {buildings.length === 0 ? (
          <Empty description="Chưa có tòa nhà nào" />
        ) : (
          <div className="max-h-[420px] overflow-y-auto space-y-3 pr-1">
            {buildings.map((b) => {
              const bChecked = selectedBuildingIds.includes(b.id);
              const bDisabled = isLockedSelection && !b.isPlanLocked;
              const bRooms = b.rooms || [];
              const selectedRoomsCount = bRooms.filter((r) => selectedRoomIds.includes(r.id)).length;

              return (
                <div
                  key={b.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    bChecked ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Checkbox
                      checked={bChecked}
                      disabled={bDisabled}
                      onChange={() => toggleBuilding(b)}
                      aria-label={`Chọn tòa nhà ${b.name}`}
                    >
                      <span className="font-semibold text-slate-800">{b.name}</span>
                    </Checkbox>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">
                        Phòng: {selectedRoomsCount}/{maxRoomsPerBuilding === -1 ? '∞' : maxRoomsPerBuilding}
                      </span>
                      {bChecked ? (
                        <Tag color="success" className="m-0 inline-flex items-center gap-1">
                          <Unlock className="w-3 h-3" aria-hidden="true" /> Hoạt động
                        </Tag>
                      ) : (
                        <Tag color="warning" className="m-0 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" aria-hidden="true" /> Tạm khóa
                        </Tag>
                      )}
                    </div>
                  </div>

                  {bRooms.length > 0 && (
                    <div className="mt-3 pl-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {bRooms.map((r) => {
                        const rChecked = selectedRoomIds.includes(r.id);
                        const rDisabled = !bChecked || (isLockedSelection && !r.isPlanLocked);
                        return (
                          <div
                            key={r.id}
                            className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                              rChecked ? 'border-teal-300 bg-white' : 'border-slate-200 bg-slate-100/70'
                            }`}
                          >
                            <Checkbox
                              checked={rChecked}
                              disabled={rDisabled}
                              onChange={() => toggleRoom(b, r)}
                              aria-label={`Phòng ${r.roomNumber}`}
                            >
                              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <DoorOpen className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                Phòng {r.roomNumber}
                              </span>
                            </Checkbox>
                            {r.status === 'occupied' && (
                              <Tag color="blue" className="m-0 text-[10px]">Đang thuê</Tag>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
