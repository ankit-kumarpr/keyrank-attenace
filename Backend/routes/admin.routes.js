const express = require("express");
const router = express.Router();

const {
    createEmployee,
    getEmployees,
    getEmployeeById,
    updateEmployee,
    changeEmployeeStatus,
    resetEmployeePassword,
    deleteEmployee,
    parseEmployeePayload,
} = require("../controllers/admin.controller");
const {
    createDepartment,
    getDepartments,
    getDepartmentById,
    updateDepartment,
    changeDepartmentStatus,
    deleteDepartment,
} = require("../controllers/department.controller");
const {
    createDesignation,
    getDesignations,
    getDesignationById,
    getDesignationsByDepartment,
    updateDesignation,
    changeDesignationStatus,
    deleteDesignation,
} = require("../controllers/designation.controller");
const { employeeCreateValidator } = require("../validators/auth.validator");
const validate = require("../middlewares/validate.middleware");
const {
    receiveEmployeeFiles,
    receiveAdminAttendanceFiles,
    receiveProfilePhoto,
    receiveCompanyLogo,
    receiveLeaveAttachment,
} = require("../config/cloudinary");
const {
    createLeaveType,
    getLeaveTypes,
    getLeaveTypeById,
    updateLeaveType,
    changeLeaveTypeStatus,
    deleteLeaveType,
} = require("../controllers/leaveType.controller");
const {
    createAllocation,
    bulkAssignAllocations,
    getAllocations,
    getAllocationById,
    getEmployeeLeaveBalance,
    updateAllocation,
    deleteAllocation,
} = require("../controllers/leaveAllocation.controller");
const {
    adminCreateLeave,
    getLeaves,
    getLeaveById,
    adminUpdateLeave,
    changeLeaveStatus,
    adminDeleteLeave,
} = require("../controllers/leave.controller");
const { authenticate, authorize } = require("../middlewares/auth.middleware");
const {
    getAdminReport,
    getDailyReport,
    getEmployeeMonthReport,
    getAttendanceDetails,
    setAttendance,
    getAttendanceAudits,
} = require("../controllers/attendance.controller");
const { getMyProfile, updateMyProfile } = require("../controllers/auth.controller");
const { getCompanyProfile, updateCompanyProfile } = require("../controllers/company.controller");

router.use(authenticate, authorize("ADMIN"));

router.get("/profile", getMyProfile);
router.patch("/profile", receiveProfilePhoto, updateMyProfile);

router.get("/company-profile", getCompanyProfile);
router.patch("/company-profile", receiveCompanyLogo, updateCompanyProfile);

router.post("/employees/create", receiveEmployeeFiles, parseEmployeePayload, employeeCreateValidator, validate, createEmployee);
router.get("/employees/list", getEmployees);
router.get("/employees/details/:id", getEmployeeById);
router.patch("/employees/update/:id", receiveEmployeeFiles, parseEmployeePayload, updateEmployee);
router.patch("/employees/status/:id", changeEmployeeStatus);
router.post("/employees/reset-password/:id", resetEmployeePassword);
router.delete("/employees/:id", deleteEmployee);

router.post("/departments/create", createDepartment);
router.get("/departments/list", getDepartments);
router.get("/departments/details/:id", getDepartmentById);
router.patch("/departments/update/:id", updateDepartment);
router.patch("/departments/status/:id", changeDepartmentStatus);
router.delete("/departments/:id", deleteDepartment);

router.get("/attendance/report", getAdminReport);
router.get("/attendance/daily", getDailyReport);
router.get("/attendance/details/:id", getAttendanceDetails);
router.get("/attendance/employee/:id", getEmployeeMonthReport);
router.get("/attendance/audits", getAttendanceAudits);
router.put("/attendance/set", receiveAdminAttendanceFiles, setAttendance);
router.patch("/attendance/set", receiveAdminAttendanceFiles, setAttendance);

router.post("/designations/create", createDesignation);
router.get("/designations/list", getDesignations);
router.get("/designations/details/:id", getDesignationById);
router.get("/designations/list/department/:departmentId", getDesignationsByDepartment);
router.patch("/designations/update/:id", updateDesignation);
router.patch("/designations/status/:id", changeDesignationStatus);
router.delete("/designations/:id", deleteDesignation);

router.post("/leave-types/create", createLeaveType);
router.get("/leave-types/list", getLeaveTypes);
router.get("/leave-types/details/:id", getLeaveTypeById);
router.patch("/leave-types/update/:id", updateLeaveType);
router.patch("/leave-types/status/:id", changeLeaveTypeStatus);
router.delete("/leave-types/:id", deleteLeaveType);

router.post("/leave-allocations/create", createAllocation);
router.post("/leave-allocations/bulk", bulkAssignAllocations);
router.get("/leave-allocations/list", getAllocations);
router.get("/leave-allocations/details/:id", getAllocationById);
router.get("/leave-allocations/employee/:id", getEmployeeLeaveBalance);
router.patch("/leave-allocations/update/:id", updateAllocation);
router.delete("/leave-allocations/:id", deleteAllocation);

router.post("/leaves/create", receiveLeaveAttachment, adminCreateLeave);
router.get("/leaves/list", getLeaves);
router.get("/leaves/details/:id", getLeaveById);
router.patch("/leaves/update/:id", receiveLeaveAttachment, adminUpdateLeave);
router.patch("/leaves/status/:id", changeLeaveStatus);
router.delete("/leaves/:id", adminDeleteLeave);

module.exports = router;
