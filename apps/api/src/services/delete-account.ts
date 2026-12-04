import type { CommunitySpace, DemoDatabase } from '@gc/shared';
import { spaceFor } from './community-space';

type CommunityRecords = Pick<CommunitySpace, 'channels' | 'messages' | 'events' | 'eventParticipants' | 'invites' | 'auditLogs'>;

function removeCommunityRecords(records: CommunityRecords, userId: string): void {
  records.messages = records.messages.filter(message => message.authorId !== userId);
  records.eventParticipants = records.eventParticipants.filter(participant => participant.userId !== userId);
  records.invites = records.invites.filter(invite => invite.createdBy !== userId);
  records.auditLogs = records.auditLogs.filter(log => log.actorId !== userId && log.targetId !== userId);
  for (const channel of records.channels) {
    if (channel.createdBy === userId) delete channel.createdBy;
    channel.allowedUserIds = channel.allowedUserIds?.filter(id => id !== userId);
  }
  for (const event of records.events) {
    event.invitedUserIds = event.invitedUserIds.filter(id => id !== userId);
  }
}

export function deleteAccount(database: DemoDatabase, userId: string): void {
  const user = database.users.find(candidate => candidate.id === userId)!;
  const activeIds = new Set(database.users.filter(candidate => candidate.id !== userId && candidate.memberStatus === 'active').map(candidate => candidate.id));

  const spaces = new Map(database.communitySpaces?.map(space => [space.community.id, space]));
  const removedCommunityIds = new Set<string>();
  removeCommunityRecords(database, userId);

  for (const entry of database.communityDirectory ?? []) {
    const wasMember = entry.memberIds.includes(userId);
    if (entry.community.id !== database.community.id && (wasMember || entry.createdBy === userId) && !spaces.has(entry.community.id)) {
      spaces.set(entry.community.id, spaceFor(database, entry.community.id));
    }
    entry.memberIds = entry.memberIds.filter(id => id !== userId);
  }

  for (const space of spaces.values()) {
    removeCommunityRecords(space, userId);
    const deletedMembership = space.memberships.find(member => member.userId === userId);
    space.memberships = space.memberships.filter(member => member.userId !== userId);
    if (!space.memberships.length && deletedMembership) {
      removedCommunityIds.add(space.community.id);
    } else if (deletedMembership?.roleId === 'role-owner') {
      const successor = space.memberships.find(member => member.memberStatus === 'active' && activeIds.has(member.userId)) ?? space.memberships[0];
      if (successor) successor.roleId = 'role-owner';
    }
  }

  const primary = database.communityDirectory?.find(entry => entry.community.id === database.community.id);
  const primarySuccessor = database.users.find(candidate =>
    activeIds.has(candidate.id) && (!primary || primary.memberIds.includes(candidate.id))
    && (database.primaryMemberStatuses?.[candidate.id] ?? 'active') === 'active',
  );
  if (user.roleId === 'role-owner' && primarySuccessor) primarySuccessor.roleId = 'role-owner';
  if (database.communitySpaces || spaces.size) {
    database.communitySpaces = [...spaces.values()].filter(space => !removedCommunityIds.has(space.community.id));
  }
  database.communityDirectory = database.communityDirectory?.filter(entry => !removedCommunityIds.has(entry.community.id));
  for (const entry of database.communityDirectory ?? []) {
    if (entry.createdBy !== userId) continue;
    const owner = spaces.get(entry.community.id)?.memberships.find(member => member.roleId === 'role-owner');
    entry.createdBy = owner?.userId ?? (entry === primary ? primarySuccessor?.id : entry.memberIds[0]) ?? entry.community.id;
  }

  const demoAccountIds = database.demoAccountIds ?? database.users.slice(0, 5).map(candidate => candidate.id);
  database.users = database.users.filter(candidate => candidate.id !== userId);
  if (database.primaryMemberStatuses) delete database.primaryMemberStatuses[userId];
  database.demoAccountIds = demoAccountIds.filter(id => id !== userId);
  database.userSettings = database.userSettings?.filter(settings => settings.userId !== userId);
  database.notes = database.notes?.filter(note => note.userId !== userId);

  const removedThreadIds = new Set<string>();
  database.directThreads = database.directThreads.filter(thread => {
    thread.participantIds = thread.participantIds.filter(id => id !== userId);
    if (thread.participantIds.length >= 2) return true;
    removedThreadIds.add(thread.id);
    return false;
  });
  database.directMessages = database.directMessages.filter(message => message.authorId !== userId && !removedThreadIds.has(message.threadId));
  database.accessRequests = database.accessRequests?.filter(request =>
    request.requesterId !== userId && request.recipientId !== userId
    && !removedCommunityIds.has(request.communityId)
    && !(request.kind === 'direct' && removedThreadIds.has(request.targetId)),
  );
  for (const request of database.accessRequests ?? []) {
    request.participantIds = request.participantIds.filter(id => id !== userId);
  }
}
