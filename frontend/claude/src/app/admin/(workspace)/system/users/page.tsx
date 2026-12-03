import Link from "next/link";
import { StatusBadge, Notice } from "@/components/admin/ui";
import { ConfirmSubmit } from "@/components/admin/ui-client";
import {
  CreateStaffForm,
  PermissionGrantsForm,
  RoleAssignmentForm,
  RoleMatrixForm,
} from "@/components/admin/system/forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/design-system/Card";
import { PageHeader } from "@/components/design-system/PageHeader";
import {
  countOtherOwners,
  createStaffMember,
  getRolePermissionMatrix,
  getStaffMembers,
  removeStaffAccess,
  setRolePermissions,
  setUserPermissions,
  setUserRoles,
} from "@/lib/admin/users";
import { MATRIX_ROLES } from "@/lib/admin/reference-adapt";
import {
  PERMISSION_LABELS,
  STAFF_ROLE_GROUPS,
  STAFF_ROLE_LABELS,
} from "@/lib/admin/constants";
import { requireStaff } from "@/lib/admin/authorization";

export default async function UserRolePage() {
  const session = await requireStaff();
  const staff = await getStaffMembers();
  const matrix = await getRolePermissionMatrix();
  const members = staff?.members ?? [];
  const ownerCount = members.filter((member) =>
    member.roles.includes("owner"),
  ).length;

  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <div className="space-y-6">
        <PageHeader
          title="User role"
          description="Staff and access."
          actions={
            <Link className="aa-button" href="/admin/accept-invite">
              Invite flow
            </Link>
          }
        >
          <p className="text-[13px] font-medium text-admin-text-secondary">
            System
          </p>
        </PageHeader>
        <Notice kind="info">
          Manage staff access.
        </Notice>
        {staff?.permissionsFromDefaults ? (
          <Notice kind="warning">
            Access data could not be loaded.
          </Notice>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Add a user</CardTitle>
            <CardDescription>
              Add staff with email and role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateStaffForm action={createStaffMember} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle headingLevel="h2">Role access matrix</CardTitle>
            <CardDescription>
              Access by role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {matrix.fromDefaults ? (
              <Notice kind="warning">
                Access data could not be loaded.
              </Notice>
            ) : null}
            <div className="grid gap-6">
              {MATRIX_ROLES.map((role) => (
                <RoleMatrixForm
                  key={role}
                  action={setRolePermissions}
                  role={role}
                  granted={matrix.grants[role]}
                />
              ))}
            </div>
          </CardContent>
        </Card>
        {staff === null ? (
          <Notice kind="warning">
            Staff could not be loaded.
          </Notice>
        ) : members.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle headingLevel="h2">No staff members found</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6 text-admin-text">
                No staff found.
              </p>
            </CardContent>
          </Card>
        ) : (
          members.map((member) => {
            const isSelf = member.userId === session.user.id;
            const isSoleOwner =
              member.roles.includes("owner") && ownerCount <= 1;
            const others = countOtherOwners(members, member.userId);
            const roleGranted = member.permissions.filter(
              (permission) => !member.userGrants.includes(permission),
            );
            return (
              <Card key={member.userId}>
                <CardHeader>
                  <CardTitle headingLevel="h2">{member.displayName || "No display name"}</CardTitle>
                  {isSelf ? (
                    <CardDescription>This is you</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <div className="mb-3 flex flex-wrap gap-2">
                    {member.roles.map((role) => (
                      <StatusBadge key={role} tone="info">
                        {STAFF_ROLE_LABELS[role]} · {STAFF_ROLE_GROUPS[role]}
                      </StatusBadge>
                    ))}
                  </div>
                  <p className="mb-4 text-sm leading-6 text-admin-text-secondary">
                    Access:{" "}
                    {member.permissions.length > 0
                      ? member.permissions
                          .map((permission) => PERMISSION_LABELS[permission])
                          .join(", ")
                      : "No access"}
                    {member.permissions.includes("costs.read")
                      ? " (can view cost prices)"
                      : " (cost prices hidden)"}
                  </p>
                  <RoleAssignmentForm
                    action={setUserRoles}
                    userId={member.userId}
                    currentRoles={member.roles}
                    isSoleOwner={isSoleOwner}
                  />
                  <div className="mt-4">
                    <PermissionGrantsForm
                      action={setUserPermissions}
                      userId={member.userId}
                      userGrants={member.userGrants}
                      roleGranted={roleGranted}
                    />
                  </div>
                  <div className="mt-4">
                    <ConfirmSubmit
                      action={removeStaffAccess}
                      fields={{ user_id: member.userId }}
                      buttonLabel="Remove staff access"
                      ariaLabel={`Remove staff access for ${member.displayName || "this member"}`}
                      confirmTitle="Remove staff access?"
                      confirmBody={
                        others === 0 && member.roles.includes("owner")
                          ? "Add another owner first."
                          : "Staff access will be removed."
                      }
                      confirmLabel="Remove access"
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </main>
  );
}
