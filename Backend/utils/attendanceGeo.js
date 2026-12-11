const CompanyProfile = require("../models/CompanyProfile");
const { assertLatLng, distanceMeters } = require("./geo");

/**
 * Validates employee punch location against company geofence.
 * Returns meta for response, or throws { status, message, code, meta }.
 */
const assertPunchWithinCompanyRange = async (req) => {
    const company = await CompanyProfile.findOne({ key: "default" }).lean();
    if (!company?.location) {
        const error = new Error("Company location is not configured. Ask admin to set Company Profile first.");
        error.status = 400;
        error.code = "COMPANY_LOCATION_MISSING";
        throw error;
    }

    const employeePoint = assertLatLng(req.body.latitude, req.body.longitude);
    const distance = distanceMeters(
        employeePoint.latitude,
        employeePoint.longitude,
        company.location.latitude,
        company.location.longitude,
    );
    const allowed = Number(company.attendanceRangeMeters) || 100;

    if (distance > allowed) {
        const error = new Error(
            `You are outside the attendance range. Distance ${Math.round(distance)}m, allowed ${allowed}m.`,
        );
        error.status = 403;
        error.code = "OUTSIDE_ATTENDANCE_RANGE";
        error.meta = {
            distanceMeters: Math.round(distance),
            allowedRangeMeters: allowed,
            companyLocation: company.location,
            yourLocation: employeePoint,
        };
        throw error;
    }

    return {
        distanceMeters: Math.round(distance),
        allowedRangeMeters: allowed,
        companyLocation: company.location,
        yourLocation: employeePoint,
    };
};

module.exports = { assertPunchWithinCompanyRange };
