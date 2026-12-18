export type WorkspaceRootProfile = "visible_projects" | "canonical_sync";

export type ProjectSessionTarget = {
  type: "project";
  projectId: string;
  branchName: string;
};

export type WorkspaceSessionTarget = {
  type: "workspace";
  ownerUserId: string;
  rootProfile: WorkspaceRootProfile;
};

export type SessionTarget = ProjectSessionTarget | WorkspaceSessionTarget;

export type SessionTargetColumns = {
  projectId: string | null;
  branchName: string | null;
  workspaceOwnerId: string | null;
  workspaceRootProfile: WorkspaceRootProfile | null;
};

export function sessionTargetFromColumns(columns: SessionTargetColumns): SessionTarget {
  if (
    columns.projectId !== null &&
    columns.branchName !== null &&
    columns.workspaceOwnerId === null &&
    columns.workspaceRootProfile === null
  ) {
    return {
      type: "project",
      projectId: columns.projectId,
      branchName: columns.branchName,
    };
  }

  if (
    columns.projectId === null &&
    columns.branchName === null &&
    columns.workspaceOwnerId !== null &&
    columns.workspaceRootProfile !== null
  ) {
    return {
      type: "workspace",
      ownerUserId: columns.workspaceOwnerId,
      rootProfile: columns.workspaceRootProfile,
    };
  }

  throw new Error("Chat session has an invalid execution target");
}

export function sessionTargetToColumns(target: SessionTarget): SessionTargetColumns {
  return target.type === "project"
    ? {
        projectId: target.projectId,
        branchName: target.branchName,
        workspaceOwnerId: null,
        workspaceRootProfile: null,
      }
    : {
        projectId: null,
        branchName: null,
        workspaceOwnerId: target.ownerUserId,
        workspaceRootProfile: target.rootProfile,
      };
}

/**
 * Internal key for in-memory session registries. It is never exposed as a
 * project identifier or persisted in user-facing data.
 */
export function sessionTargetScopeKey(target: SessionTarget): string {
  return target.type === "project"
    ? target.projectId
    : `workspace:${target.ownerUserId}:${target.rootProfile}`;
}

export function sessionTargetEquals(left: SessionTarget, right: SessionTarget): boolean {
  if (left.type !== right.type) return false;
  if (left.type === "project" && right.type === "project") {
    return left.projectId === right.projectId && left.branchName === right.branchName;
  }
  return (
    left.type === "workspace" &&
    right.type === "workspace" &&
    left.ownerUserId === right.ownerUserId &&
    left.rootProfile === right.rootProfile
  );
}
