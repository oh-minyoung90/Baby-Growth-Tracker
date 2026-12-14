import { Navigate, type RouteObject } from 'react-router'
import { LoginPage } from '@/features/auth/LoginPage'
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/RouteGuards'
import { BodyPage } from '@/features/body/BodyPage'
import { ChildEditPage } from '@/features/child/ChildEditPage'
import { ChildSetupPage } from '@/features/child/ChildSetupPage'
import { RequireChild } from '@/features/child/RequireChild'
import { FoodDetailPage } from '@/features/food/FoodDetailPage'
import { FoodsPage } from '@/features/food/FoodsPage'
import { GrowthLayout } from '@/features/growth/GrowthLayout'
import { HomePage } from '@/features/home/HomePage'
import { MealsLayout } from '@/features/meal/MealsLayout'
import { MealWeekPage } from '@/features/meal/MealWeekPage'
import { MilestoneFormPage } from '@/features/milestone/MilestoneFormPage'
import { RecipeDetailPage } from '@/features/recipe/RecipeDetailPage'
import { RecipeFormPage } from '@/features/recipe/RecipeFormPage'
import { RecipesPage } from '@/features/recipe/RecipesPage'
import { PreparationLayout } from '@/features/preparation/PreparationLayout'
import { TasksPage } from '@/features/preparation/TasksPage'
import { TaskFormPage } from '@/features/preparation/TaskFormPage'
import { ShoppingPage } from '@/features/shopping/ShoppingPage'
import { ShoppingFormPage } from '@/features/shopping/ShoppingFormPage'
import { AccountDeletionPage } from '@/features/settings/AccountDeletionPage'
import { PrivacyPage } from '@/features/settings/PrivacyPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { SleepDefaultsPage } from '@/features/sleep/SleepDefaultsPage'
import { SleepFormPage } from '@/features/sleep/SleepFormPage'
import { SleepPage } from '@/features/sleep/SleepPage'
import { TimelinePage } from '@/features/timeline/TimelinePage'
import { AppLayout, type AppRouteHandle } from './AppLayout'
import { RouteError } from './RouteError'

/**
 * 화면 주소 (기능요구사항서 2.1)
 * /login                     로그인 (SCR-01)
 * /                          홈 (SCR-03)
 * /sleep                     수면 (SCR-08)
 * /sleep/new?date=YYYY-MM-DD 수면 입력 (SCR-08). date가 없으면 어제
 * /sleep/:id                 수면 수정 (SCR-08)
 * /growth/timeline           성장 > 기록: 발달 타임라인 (SCR-07)
 *   ?types=word,measure&period=this|last|custom&from=&to=  필터 (features/timeline/timeline.ts)
 * /growth/body               성장 > 키·몸무게 (SCR-04)
 *   ?record=new|<id>         입력·수정 바텀 시트 열기 (lib/useSheetParam)
 * /milestones/new?type=word  발달 기록 입력 (SCR-05). type: word|behavior|expression
 * /milestones/:id            발달 기록 수정 (SCR-05)
 * /meals/week|foods|recipes  식사 (SCR-10~12)
 * /setup                     아이 정보 첫 등록 (SCR-02)
 * /settings                  설정 (SCR-09), /settings/child 아이 정보 수정
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/account-deletion', element: <AccountDeletionPage /> },
      {
        element: <RedirectIfSignedIn />,
        children: [{ path: '/login', element: <LoginPage /> }],
      },
      {
        element: <RequireAuth />,
        children: [
          // 아이 정보 첫 등록 (SCR-02): 메뉴 없이 전체 화면
          { path: '/setup', element: <ChildSetupPage /> },
          {
            // 아이 정보가 없으면 /setup으로 보낸다 (FR-CHILD-01)
            element: <RequireChild />,
            children: [
              {
                element: <AppLayout />,
                children: [
                  { index: true, element: <HomePage /> },
                  { path: 'sleep', element: <SleepPage /> },
                  {
                    path: 'growth',
                    element: <GrowthLayout />,
                    children: [
                      { index: true, element: <Navigate to="timeline" replace /> },
                      { path: 'timeline', element: <TimelinePage /> },
                      { path: 'body', element: <BodyPage /> },
                    ],
                  },
                  // 입력 화면: 모바일에서 하단 탭 없이 전체 화면 (components/FormPage)
                  {
                    path: 'milestones/new',
                    element: <MilestoneFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'milestones/:id',
                    element: <MilestoneFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'sleep/new',
                    element: <SleepFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'sleep/:id',
                    element: <SleepFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'meals/recipes/new',
                    element: <RecipeFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'meals/recipes/:id/edit',
                    element: <RecipeFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'meals',
                    element: <MealsLayout />,
                    children: [
                      { index: true, element: <Navigate to="week" replace /> },
                      { path: 'week', element: <MealWeekPage /> },
                      { path: 'foods', element: <FoodsPage /> },
                      { path: 'foods/:id', element: <FoodDetailPage /> },
                      { path: 'recipes', element: <RecipesPage /> },
                      { path: 'recipes/:id', element: <RecipeDetailPage /> },
                    ],
                  },
                  {
                    element: <PreparationLayout />,
                    children: [
                      { path: 'preparation', element: <TasksPage /> },
                      { path: 'shopping', element: <ShoppingPage /> },
                    ],
                  },
                  {
                    path: 'preparation/tasks/new',
                    element: <TaskFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'preparation/tasks/:id/edit',
                    element: <TaskFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'shopping/new',
                    element: <ShoppingFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  {
                    path: 'shopping/:id/edit',
                    element: <ShoppingFormPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                  { path: 'settings', element: <SettingsPage /> },
                  { path: 'settings/child', element: <ChildEditPage /> },
                  {
                    path: 'settings/sleep-defaults',
                    element: <SleepDefaultsPage />,
                    handle: { hideBottomNav: true } satisfies AppRouteHandle,
                  },
                ],
              },
            ],
          },
        ],
      },
      // 공통 컴포넌트 확인 화면: 개발 서버에서만 (운영 빌드에서는 이 줄이 통째로 빠진다)
      ...(import.meta.env.DEV
        ? [
            {
              path: '/dev/ui',
              lazy: async () => ({ Component: (await import('./dev/UiPreview')).default }),
            },
          ]
        : []),
      { path: '*', element: <RouteError notFound /> },
    ],
  },
]
