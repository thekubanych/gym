import {
  type CleanlinessCategoryDto,
  type CleanlinessCheckDto,
  type MonitoringExportQuery,
  type MonitoringOverview,
  type MonitoringPersonResponse,
  type MonitoringQuery,
  type MonitoringTeamResponse,
  type CleanlinessTeamResponse,
  type CleanlinessWeekResponse,
  type CreateCleanlinessCategoryRequest,
  type NoticeAudienceResponse,
  type NoticesResponse,
  type PeopleSearchResponse,
  type PersonCardDto,
  type SaveCleanlinessRequest,
  type SendNoticeRequest,
  type SendNoticeResponse,
  type SentNoticeDto,
  type UpdateCleanlinessCategoryRequest,
  type AdminTeamDto,
  type AdminUserDto,
  type ClubPublicInfo,
  type ClubSettings,
  type CreateExerciseRequest,
  type CreateMemberRequest,
  type ManageAssignRequest,
  type PerformanceReportQuery,
  type ManageCreateUserRequest,
  type RatingPeriod,
  type RatingResponse,
  type CreatePlanItemRequest,
  type CreateUserRequest,
  type CreateUserResponse,
  type DailyRangeResponse,
  type DayDto,
  type ExerciseDto,
  type IsoDate,
  type IssuedCredentials,
  type LoginRequest,
  type MeResponse,
  type OverviewResponse,
  type PlanDto,
  type PlanItemDto,
  type PushSubscriptionRequest,
  type ReportQuery,
  type Role,
  type SaveDayRequest,
  type SavePlanRequest,
  type StructureResponse,
  type TeamListItemDto,
  type TeamResponse,
  type UpdateExerciseRequest,
  type UpdatePlanItemRequest,
  type UpdateUserRequest,
  type WeekDto,
} from '@club/shared';
import { apiDownload, apiFetch } from './client';

export { ApiRequestError, NetworkError, isNetworkError } from './client';

function qs(params: Record<string, string | undefined | null | boolean>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

/** The one typed client of the portal API. */
export const api = {
  auth: {
    login: (body: LoginRequest) => apiFetch<MeResponse>('/auth/login', { method: 'POST', body }),
    logout: () => apiFetch<{ ok: true }>('/auth/logout', { method: 'POST' }),
    club: () => apiFetch<ClubPublicInfo>('/auth/club'),
  },
  me: () => apiFetch<MeResponse>('/me'),
  exercises: () => apiFetch<ExerciseDto[]>('/exercises'),
  planItems: () => apiFetch<PlanItemDto[]>('/plan-items'),

  daily: {
    get: (date: IsoDate) => apiFetch<DayDto>(`/daily/${date}`),
    week: (weekStart: IsoDate) => apiFetch<WeekDto>(`/daily/week/${weekStart}`),
    save: (date: IsoDate, body: SaveDayRequest) =>
      apiFetch<DayDto>(`/daily/${date}`, { method: 'PUT', body }),
    range: (from: IsoDate, to: IsoDate) =>
      apiFetch<DailyRangeResponse>(`/daily${qs({ from, to })}`),
  },

  team: {
    get: () => apiFetch<TeamResponse>('/team'),
    getDay: (userId: string, date: IsoDate) =>
      apiFetch<DayDto>(`/team/members/${userId}/daily/${date}`),
    getWeek: (userId: string, weekStart: IsoDate) =>
      apiFetch<WeekDto>(`/team/members/${userId}/week/${weekStart}`),
    saveDay: (userId: string, date: IsoDate, body: SaveDayRequest) =>
      apiFetch<DayDto>(`/team/members/${userId}/daily/${date}`, { method: 'PUT', body }),
    removeMember: (userId: string) =>
      apiFetch<{ ok: true }>(`/team/members/${userId}`, { method: 'DELETE' }),
    resetMemberPassword: (userId: string, password?: string) =>
      apiFetch<IssuedCredentials>(`/team/members/${userId}/reset-password`, {
        method: 'POST',
        body: { password },
      }),
    createMember: (body: CreateMemberRequest) =>
      apiFetch<CreateUserResponse>('/team/members', { method: 'POST', body }),
  },

  rating: {
    get: (
      period: RatingPeriod,
      opts: { date?: IsoDate; from?: IsoDate; to?: IsoDate; teamId?: string } = {},
    ) => apiFetch<RatingResponse>(`/rating${qs({ period, ...opts })}`),
  },

  manage: {
    list: () => apiFetch<AdminUserDto[]>('/manage/users'),
    create: (body: ManageCreateUserRequest) =>
      apiFetch<CreateUserResponse>('/manage/users', { method: 'POST', body }),
    resetPassword: (id: string, password?: string) =>
      apiFetch<IssuedCredentials>(`/manage/users/${id}/reset-password`, {
        method: 'POST',
        body: { password },
      }),
    assign: (id: string, body: ManageAssignRequest) =>
      apiFetch<AdminUserDto>(`/manage/users/${id}/assign`, { method: 'POST', body }),
    remove: (id: string) => apiFetch<{ ok: true }>(`/manage/users/${id}`, { method: 'DELETE' }),
  },

  plans: {
    teams: () => apiFetch<TeamListItemDto[]>('/plans/teams'),
    get: (weekStart: IsoDate, teamId?: string) =>
      apiFetch<PlanDto>(`/plans/${weekStart}${qs({ teamId })}`),
    save: (weekStart: IsoDate, body: SavePlanRequest, teamId?: string) =>
      apiFetch<PlanDto>(`/plans/${weekStart}${qs({ teamId })}`, { method: 'PUT', body }),
  },

  overview: (params: { date?: IsoDate; coachId?: string; teamId?: string }) =>
    apiFetch<OverviewResponse>(`/overview${qs(params)}`),

  people: {
    search: (q: string) => apiFetch<PeopleSearchResponse>(`/people${qs({ q })}`),
    get: (id: string) => apiFetch<PersonCardDto>(`/people/${id}`),
    range: (id: string, from: IsoDate, to: IsoDate) =>
      apiFetch<DailyRangeResponse>(`/people/${id}/range${qs({ from, to })}`),
    week: (id: string, weekStart: IsoDate) => apiFetch<WeekDto>(`/people/${id}/week/${weekStart}`),
  },

  notices: {
    inbox: () => apiFetch<NoticesResponse>('/notices'),
    read: (ids?: string[]) =>
      apiFetch<{ updated: number }>('/notices/read', { method: 'POST', body: { ids } }),
    audience: () => apiFetch<NoticeAudienceResponse>('/notices/audience'),
    sent: () => apiFetch<SentNoticeDto[]>('/notices/sent'),
    send: (body: SendNoticeRequest) =>
      apiFetch<SendNoticeResponse>('/notices', { method: 'POST', body }),
  },

  cleanliness: {
    week: (weekStart?: IsoDate) =>
      apiFetch<CleanlinessWeekResponse>(`/cleanliness${qs({ weekStart })}`),
    save: (teamId: string, date: IsoDate, body: SaveCleanlinessRequest) =>
      apiFetch<{ check: CleanlinessCheckDto | null }>(`/cleanliness/${teamId}/${date}`, {
        method: 'PUT',
        body,
      }),
    team: (teamId: string, date?: IsoDate) =>
      apiFetch<CleanlinessTeamResponse>(`/cleanliness/team/${teamId}${qs({ date })}`),
  },

  monitoring: {
    overview: (query: MonitoringQuery) =>
      apiFetch<MonitoringOverview>(`/monitoring${qs({ ...query })}`),
    team: (teamId: string, query: MonitoringQuery) =>
      apiFetch<MonitoringTeamResponse>(`/monitoring/team/${teamId}${qs({ ...query })}`),
    person: (id: string, query: MonitoringQuery) =>
      apiFetch<MonitoringPersonResponse>(`/monitoring/person/${id}${qs({ ...query })}`),
    download: (query: MonitoringExportQuery) =>
      apiDownload(`/monitoring/export${qs({ ...query })}`),
  },

  reports: {
    /** The Excel file of a week or a month, within what the signed-in user may see. */
    download: (query: ReportQuery) => apiDownload(`/reports/export${qs({ ...query })}`),
    downloadPerformance: (query: PerformanceReportQuery) =>
      apiDownload(`/reports/performance${qs({ ...query })}`),
  },

  admin: {
    users: {
      list: (params: { q?: string; role?: Role; includeInactive?: boolean }) =>
        apiFetch<AdminUserDto[]>(`/admin/users${qs(params)}`),
      create: (body: CreateUserRequest) =>
        apiFetch<CreateUserResponse>('/admin/users', { method: 'POST', body }),
      update: (id: string, body: UpdateUserRequest) =>
        apiFetch<AdminUserDto>(`/admin/users/${id}`, { method: 'PATCH', body }),
      removePermanently: (id: string) =>
        apiFetch<{ ok: true }>(`/admin/users/${id}?permanent=true`, { method: 'DELETE' }),
      deactivate: (id: string) =>
        apiFetch<AdminUserDto>(`/admin/users/${id}`, { method: 'DELETE' }),
      resetPassword: (id: string, password?: string) =>
        apiFetch<IssuedCredentials>(`/admin/users/${id}/reset-password`, {
          method: 'POST',
          body: { password },
        }),
      getDay: (id: string, date: IsoDate) => apiFetch<DayDto>(`/admin/users/${id}/daily/${date}`),
      getWeek: (id: string, weekStart: IsoDate) =>
        apiFetch<WeekDto>(`/admin/users/${id}/week/${weekStart}`),
      saveDay: (id: string, date: IsoDate, body: SaveDayRequest) =>
        apiFetch<DayDto>(`/admin/users/${id}/daily/${date}`, { method: 'PUT', body }),
    },
    teams: {
      list: () => apiFetch<AdminTeamDto[]>('/admin/teams'),
      create: (body: { name: string; coachId?: string | null }) =>
        apiFetch<AdminTeamDto>('/admin/teams', { method: 'POST', body }),
      update: (id: string, body: { name?: string; coachId?: string | null }) =>
        apiFetch<AdminTeamDto>(`/admin/teams/${id}`, { method: 'PATCH', body }),
      remove: (id: string, deletePlans = false) =>
        apiFetch<{ ok: true }>(`/admin/teams/${id}${deletePlans ? '?deletePlans=true' : ''}`, {
          method: 'DELETE',
        }),
    },
    structure: () => apiFetch<StructureResponse>('/admin/structure'),
    exercises: {
      list: () => apiFetch<ExerciseDto[]>('/admin/exercises'),
      create: (body: CreateExerciseRequest) =>
        apiFetch<ExerciseDto>('/admin/exercises', { method: 'POST', body }),
      update: (id: string, body: UpdateExerciseRequest) =>
        apiFetch<ExerciseDto>(`/admin/exercises/${id}`, { method: 'PATCH', body }),
    },
    planItems: {
      list: () => apiFetch<PlanItemDto[]>('/admin/plan-items'),
      create: (body: CreatePlanItemRequest) =>
        apiFetch<PlanItemDto>('/admin/plan-items', { method: 'POST', body }),
      update: (id: string, body: UpdatePlanItemRequest) =>
        apiFetch<PlanItemDto>(`/admin/plan-items/${id}`, { method: 'PATCH', body }),
    },
    cleanlinessCategories: {
      list: () => apiFetch<CleanlinessCategoryDto[]>('/admin/cleanliness-categories'),
      create: (body: CreateCleanlinessCategoryRequest) =>
        apiFetch<CleanlinessCategoryDto>('/admin/cleanliness-categories', {
          method: 'POST',
          body,
        }),
      preset: () =>
        apiFetch<{ added: number }>('/admin/cleanliness-categories/preset', { method: 'POST' }),
      update: (id: string, body: UpdateCleanlinessCategoryRequest) =>
        apiFetch<CleanlinessCategoryDto>(`/admin/cleanliness-categories/${id}`, {
          method: 'PATCH',
          body,
        }),
    },
    settings: {
      get: () => apiFetch<ClubSettings>('/admin/settings'),
      update: (body: ClubSettings) =>
        apiFetch<ClubSettings>('/admin/settings', { method: 'PUT', body }),
    },
  },

  push: {
    subscribe: (body: PushSubscriptionRequest) =>
      apiFetch<{ ok: true }>('/push/subscriptions', { method: 'POST', body }),
    unsubscribe: (endpoint: string) =>
      apiFetch<{ ok: true }>('/push/subscriptions', { method: 'DELETE', body: { endpoint } }),
    test: () => apiFetch<{ sent: number }>('/push/test', { method: 'POST' }),
  },
};

export const queryKeys = {
  me: ['me'] as const,
  exercises: ['exercises'] as const,
  day: (userId: string, date: IsoDate) => ['day', userId, date] as const,
  week: (userId: string, weekStart: IsoDate) => ['week', userId, weekStart] as const,
  range: (from: IsoDate, to: IsoDate) => ['daily-range', from, to] as const,
  team: ['team'] as const,
  plan: (weekStart: IsoDate, teamId?: string) => ['plan', weekStart, teamId ?? 'own'] as const,
  planTeams: ['plan-teams'] as const,
  overview: (date: IsoDate | undefined, coachId?: string, teamId?: string) =>
    ['overview', date ?? 'today', coachId ?? '', teamId ?? ''] as const,
  adminUsers: (q: string, role: string, inactive: boolean) =>
    ['admin', 'users', q, role, inactive] as const,
  adminTeams: ['admin', 'teams'] as const,
  manageUsers: ['manage', 'users'] as const,
  rating: (period: string, key: string) => ['rating', period, key] as const,
  structure: ['admin', 'structure'] as const,
  adminExercises: ['admin', 'exercises'] as const,
  adminPlanItems: ['admin', 'plan-items'] as const,
  settings: ['admin', 'settings'] as const,
  adminCleanlinessCategories: ['admin', 'cleanliness-categories'] as const,
  peopleSearch: (q: string) => ['people', 'search', q] as const,
  person: (id: string) => ['people', id] as const,
  personRange: (id: string, from: IsoDate, to: IsoDate) =>
    ['people', id, 'range', from, to] as const,
  personWeek: (id: string, weekStart: IsoDate) => ['people', id, 'week', weekStart] as const,
  notices: ['notices'] as const,
  noticesSent: ['notices', 'sent'] as const,
  noticeAudience: ['notices', 'audience'] as const,
  cleanliness: (weekStart: IsoDate) => ['cleanliness', weekStart] as const,
  monitoring: (kind: string, id: string, from: IsoDate, to: IsoDate) =>
    ['monitoring', kind, id, from, to] as const,
  cleanlinessTeam: (teamId: string, month: IsoDate) =>
    ['cleanliness', 'team', teamId, month] as const,
};
