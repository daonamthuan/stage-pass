// Deliberate lint violations: six changes that name no user (DB-WRITE-001). The last one does.
type Change = (change: object) => void;

interface Table {
  update: Change;
  updateMany: Change;
  updateManyAndReturn: Change;
}

export function changeRoles(users: Table, adminId: string): void {
  const role = 'organizer';
  users.update({ where: { id: 1 }, data: { role } }); // no user
  users.updateMany({ data: { role } }); // no user
  users.updateManyAndReturn({ data: { role } }); // no user
  users.update({
    where: { id: 1 },
    data: {
      updatedBy: adminId,
      sessions: {
        updateMany: { where: {}, data: { revokedAt: null } }, // no user
        update: [{ where: { id: 2 }, data: { revokedAt: null } }], // no user
      },
      team: { update: { name: 'Organizers' } }, // no user
    },
  });
  users.update({
    where: { id: 1 },
    data: { role, updatedBy: adminId, team: { update: { name: 'All', updatedBy: adminId } } },
  });
}
