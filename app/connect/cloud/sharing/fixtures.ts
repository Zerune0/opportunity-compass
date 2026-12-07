/**
 * 测试用的档案、分享设置、卡片、邀请和屏蔽（全部虚构，只给 ./ 的测试用；页面不要 import 本文件）。
 * 档案里故意放了不该离开这台设备的东西（显示名、学校、出生日期、证据标题 / 链接 / 说明、像联系方式的写法），
 * 测试检查它们不会出现在要保存的设置里，也不会出现在页面上（证据标题只给学生自己看，单独检查）。
 */
import type { BlockRow, MyInvitationRow, TalentCardRow, TalentSettingsRow } from '@/lib/connect/cloud/client';
import type { StudentProfile } from '@/lib/types';
import { ME } from '../fixtures';
import { OTHER_PUBLISHER } from '../quests/fixtures';

export const PRIVATE = {
  displayName: 'Avery Quinn Example',
  school: 'Northside Example High School',
  birthDate: '2009-04-01',
  evidenceTitle: 'Weather station for Northside',
  evidenceUrl: 'https://example.org/avery-portfolio',
  evidenceDescription: 'Write to avery@example.com',
  profileId: 'profile-avery-1',
  evidenceId: 'evidence-weather-1',
} as const;

export function profile(over: Partial<StudentProfile> = {}): StudentProfile {
  return {
    id: PRIVATE.profileId,
    is_sample: false,
    display_name: PRIVATE.displayName,
    school_name: PRIVATE.school,
    birth_date: PRIVATE.birthDate,
    skills: [
      { name: 'Python', level: 'intermediate' },
      { name: 'Data Analysis', level: 'beginner' },
      { name: 'Underwater Basket Weaving', level: 'advanced' },
    ],
    interests: ['Robotics', 'biology', 'Knitting Circle'],
    evidence: [
      {
        id: PRIVATE.evidenceId,
        title: PRIVATE.evidenceTitle,
        kind: 'project',
        skills: ['python', 'Soldering Secrets'],
        status: 'evidence_attached',
        url: PRIVATE.evidenceUrl,
        description: PRIVATE.evidenceDescription,
        added_on: '2026-10-01',
      },
      {
        id: 'evidence-essay-2',
        title: 'Essay about rivers',
        kind: 'other',
        skills: ['writing'],
        status: 'unverified',
        added_on: '2026-10-02',
      },
    ],
    ...over,
  };
}

export const SHARE_HANDLE = '00000000-0000-4000-8000-00000000e001';

export function settingsRow(over: Partial<TalentSettingsRow> = {}): TalentSettingsRow {
  return {
    account_id: ME,
    share_handle: SHARE_HANDLE,
    locked_by_review: false,
    updated_at: '2026-12-04T09:00:00+00:00',
    sharing_on: true,
    share_skills: true,
    skills: [{ name: 'python', level: 'intermediate' }],
    share_interests: false,
    interests: [],
    share_evidence: false,
    evidence: [],
    share_note: false,
    collaboration_note: null,
    ...over,
  };
}

export function cardRow(over: Partial<TalentCardRow> = {}): TalentCardRow {
  return {
    share_handle: SHARE_HANDLE,
    skills: [{ name: 'python', level: 'intermediate' }],
    interests: null,
    evidence: null,
    collaboration_note: null,
    updated_on: '2026-12-04',
    ...over,
  };
}

export const INVITATION_ID = '00000000-0000-4000-8000-00000000f001';

export function invitationRow(over: Partial<MyInvitationRow> = {}): MyInvitationRow {
  return {
    id: INVITATION_ID,
    status: 'pending',
    sent_at: '2026-12-06T12:00:00+00:00',
    responded_at: null,
    quest_id: '00000000-0000-4000-8000-00000000c001',
    quest_title: 'Summer water-quality survey',
    quest_deadline: '2027-05-01',
    quest_source_url: 'https://example.org/water-survey',
    quest_status: 'published',
    publisher_id: OTHER_PUBLISHER,
    publisher_name: 'Riverside Ecology Lab',
    publisher_kind: 'research_group',
    publisher_status: 'verified',
    ...over,
  };
}

/** 不在列表里的邀请（任务被移除）：数据库不给标题、链接、截止日期；发布者名称照常给（已核实）。 */
export const unlistedInvitation = (over: Partial<MyInvitationRow> = {}): MyInvitationRow =>
  invitationRow({ quest_title: null, quest_deadline: null, quest_source_url: null, quest_status: 'removed', ...over });

export function blockRow(over: Partial<BlockRow> = {}): BlockRow {
  return { publisher_id: OTHER_PUBLISHER, publisher_name: 'Riverside Ecology Lab', created_at: '2026-12-03T07:00:00+00:00', ...over };
}
