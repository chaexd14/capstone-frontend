"use client";

import React, { useState, useEffect, Suspense } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useRecruiter } from "@/context/RecruiterContext";
import { Application } from "@/types/application";
import {
  DashboardSkeleton,
  PipelineSkeleton,
  PlatformManagementSkeleton,
  SystemMonitoringSkeleton,
  TableCollectionSkeleton,
  TasksSkeleton,
  TemplatesSkeleton,
} from "@/components/recruiter/AdminSkeletons";

const DashboardOverview = dynamic(
  () =>
    import("@/components/recruiter/DashboardOverview").then(
      (module) => module.DashboardOverview
    ),
  { loading: () => <DashboardSkeleton /> }
);
const JobsView = dynamic(
  () =>
    import("@/components/recruiter/JobsView").then((module) => module.JobsView),
  {
    loading: () => (
      <TableCollectionSkeleton label="Loading requisitions" withTabs />
    ),
  }
);
const AllApplicantsView = dynamic(
  () =>
    import("@/components/recruiter/AllApplicantsView").then(
      (module) => module.AllApplicantsView
    ),
  {
    loading: () => <TableCollectionSkeleton label="Loading applications" />,
  }
);
const RecruitmentPipelineView = dynamic(
  () =>
    import("@/components/recruiter/RecruitmentPipelineView").then(
      (module) => module.RecruitmentPipelineView
    ),
  { loading: () => <PipelineSkeleton /> }
);
const TasksHubView = dynamic(
  () =>
    import("@/components/recruiter/TasksHubView").then(
      (module) => module.TasksHubView
    ),
  { loading: () => <TasksSkeleton /> }
);
const TalentPoolView = dynamic(
  () =>
    import("@/components/recruiter/TalentPoolView").then(
      (module) => module.TalentPoolView
    ),
  {
    loading: () => <TableCollectionSkeleton label="Loading talent pool" />,
  }
);
const MessageTemplatesView = dynamic(
  () =>
    import("@/components/recruiter/MessageTemplatesView").then(
      (module) => module.MessageTemplatesView
    ),
  { loading: () => <TemplatesSkeleton /> }
);
const CreateJobModal = dynamic(() =>
  import("@/components/recruiter/CreateJobModal").then(
    (module) => module.CreateJobModal
  )
);
const CandidateAnalysisModal = dynamic(() =>
  import("@/components/recruiter/CandidateAnalysisModal").then(
    (module) => module.CandidateAnalysisModal
  )
);
const PlatformManagement = dynamic(
  () =>
    import("@/components/recruiter/PlatformManagement").then(
      (module) => module.PlatformManagement
    ),
  { loading: () => <PlatformManagementSkeleton /> }
);
const SystemMonitoring = dynamic(
  () =>
    import("@/components/recruiter/SystemMonitoring").then(
      (module) => module.SystemMonitoring
    ),
  { loading: () => <SystemMonitoringSkeleton /> }
);
const AdminAccountSettings = dynamic(
  () =>
    import("@/components/account/AdminAccountSettings").then(
      (module) => module.AdminAccountSettings
    ),
  {
    loading: () => (
      <TableCollectionSkeleton label="Loading account settings" />
    ),
  }
);

function AdminPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    jobs,
    applications,
    anonymize,
    isCreateJobOpen,
    setIsCreateJobOpen,
    currentUser,
    onJobCreated,
    onApplicationUpdated,
  } = useRecruiter();

  const [selectedApplication, setSelectedApplication] = useState<Application | null>(null);
  const [selectedQueue, setSelectedQueue] = useState<Application[] | undefined>(undefined);

  const handleSelectApplication = (app: Application, queue?: Application[]) => {
    setSelectedApplication(app);
    setSelectedQueue(queue);
  };

  // Check for legacy deep link: ?jobId=... and forward to dedicated dynamic route /admin/jobs/[id]
  useEffect(() => {
    const jobIdParam = searchParams.get("jobId");
    if (jobIdParam) {
      router.replace(`/admin/jobs/${jobIdParam}`);
    }
  }, [searchParams, router]);

  const activeView = searchParams.get("view") || "dashboard";
  const isSuperAdmin = currentUser?.role === "superadmin";

  if (activeView === "account") {
    return <AdminAccountSettings />;
  }

  if (isSuperAdmin) {
    return activeView === "platform" ? <PlatformManagement /> : <SystemMonitoring />;
  }

  return (
    <>
      {activeView === "platform" || activeView === "system" ? (
        <p role="alert" className="py-6 text-sm text-muted-foreground">
          System administration requires a Super Admin account.
        </p>
      ) : activeView === "jobs" ? (
        <JobsView />
      ) : activeView === "applicants" ? (
        <AllApplicantsView onSelectApplication={handleSelectApplication} />
      ) : activeView === "pipeline" ? (
        <RecruitmentPipelineView />
      ) : activeView === "tasks" ? (
        <TasksHubView onSelectApplication={handleSelectApplication} />
      ) : activeView === "talent-pool" ? (
        <TalentPoolView onSelectApplication={handleSelectApplication} />
      ) : activeView === "templates" ? (
        <MessageTemplatesView />
      ) : (
        <DashboardOverview
          jobs={jobs}
          applications={applications}
          anonymize={anonymize}
          onSelectApplication={handleSelectApplication}
        />
      )}

      {/* Global Modals for Admin Workspace */}
      {isCreateJobOpen && (
        <CreateJobModal
          isOpen={isCreateJobOpen}
          onClose={() => setIsCreateJobOpen(false)}
          onJobCreated={onJobCreated}
        />
      )}

      {selectedApplication && (
        <CandidateAnalysisModal
          isOpen={selectedApplication !== null}
          application={
            selectedApplication
              ? applications.find((a) => a.id === selectedApplication.id) ||
                selectedApplication
              : null
          }
          applicationsQueue={selectedQueue}
          onSelectApplication={setSelectedApplication}
          job={jobs.find((j) => j.id === selectedApplication?.job) || null}
          onClose={() => {
            setSelectedApplication(null);
            setSelectedQueue(undefined);
          }}
          anonymize={anonymize}
          onStatusUpdated={onApplicationUpdated}
        />
      )}
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AdminPageContent />
    </Suspense>
  );
}
