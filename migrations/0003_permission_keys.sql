UPDATE roles SET permissions_json = REPLACE(REPLACE(REPLACE(permissions_json,
  '"viewConsultationRecords"', '"reviewConsultation"'),
  '"askQuestions"', '"askQuestion"'),
  '"manageOrganizationsAndUsers"', '"manageUsersAndOrganizations"');
