const CompanyProfile = require("../models/CompanyProfile");
const { uploadCompanyLogo, destroyCloudinaryFile } = require("../config/cloudinary");
const { assertLatLng } = require("../utils/geo");
const { normalizeAddress } = require("../utils/fieldRules");
const { parseOfficeTimings, serializeOfficeTimings } = require("../utils/officeTimings");

const serializeCompany = (doc) => {
    const row = doc.toObject ? doc.toObject() : { ...doc };
    return {
        id: row._id,
        name: row.name,
        logo: row.logo?.url ? { url: row.logo.url, publicId: row.logo.publicId } : null,
        address: row.address,
        location: row.location,
        attendanceRangeMeters: row.attendanceRangeMeters,
        officeTimings: serializeOfficeTimings(row.officeTimings),
        updatedAt: row.updatedAt,
        createdAt: row.createdAt,
    };
};

const getOrNull = async () => CompanyProfile.findOne({ key: "default" });

const parseAddress = (raw) => {
    if (raw == null || raw === "") return null;
    if (typeof raw === "object") return raw;
    if (typeof raw === "string") {
        try {
            return JSON.parse(raw);
        } catch {
            const error = new Error("Address is not valid JSON");
            error.status = 400;
            throw error;
        }
    }
    return null;
};

/** Admin + employee: get company profile (singleton) */
const getCompanyProfile = async (req, res, next) => {
    try {
        const company = await getOrNull();
        if (!company) {
            return res.status(200).json({
                success: true,
                data: null,
                meta: { configured: false, note: "Company profile not set yet. Admin can configure it anytime." },
            });
        }
        res.status(200).json({
            success: true,
            data: serializeCompany(company),
            meta: { configured: true },
        });
    } catch (error) {
        next(error);
    }
};

/** Admin: create/update company profile anytime */
const updateCompanyProfile = async (req, res, next) => {
    try {
        let company = await getOrNull();

        const name = req.body.name !== undefined ? String(req.body.name || "").trim() : company?.name;
        if (!name || name.length < 2) {
            return res.status(400).json({ success: false, message: "Company name is required (min 2 characters)" });
        }

        let address;
        try {
            if (Object.prototype.hasOwnProperty.call(req.body, "address")) {
                address = parseAddress(req.body.address);
            } else {
                address = company?.address || null;
            }
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        let addressClean;
        try {
            addressClean = normalizeAddress(address);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        let location;
        try {
            const lat = req.body.latitude ?? req.body["location.latitude"] ?? company?.location?.latitude;
            const lng = req.body.longitude ?? req.body["location.longitude"] ?? company?.location?.longitude;
            location = assertLatLng(lat, lng);
        } catch (error) {
            return res.status(error.status || 400).json({ success: false, message: error.message });
        }

        let attendanceRangeMeters = company?.attendanceRangeMeters ?? 100;
        if (req.body.attendanceRangeMeters !== undefined && req.body.attendanceRangeMeters !== "") {
            attendanceRangeMeters = Number(req.body.attendanceRangeMeters);
            if (Number.isNaN(attendanceRangeMeters) || attendanceRangeMeters < 10 || attendanceRangeMeters > 50000) {
                return res.status(400).json({
                    success: false,
                    message: "attendanceRangeMeters must be between 10 and 50000",
                });
            }
        }

        let officeTimings = company?.officeTimings || null;
        const timingKeys = ["officeStartTime", "officeEndTime", "graceMinutes"];
        if (timingKeys.some((k) => req.body[k] !== undefined)) {
            try {
                officeTimings = parseOfficeTimings({
                    startTime: req.body.officeStartTime ?? company?.officeTimings?.startTime,
                    endTime: req.body.officeEndTime ?? company?.officeTimings?.endTime,
                    graceMinutes: req.body.graceMinutes ?? company?.officeTimings?.graceMinutes,
                });
            } catch (error) {
                return res.status(error.status || 400).json({ success: false, message: error.message });
            }
        }

        const removeLogo = String(req.body.removeLogo || "") === "1"
            || String(req.body.removeLogo || "").toLowerCase() === "true";

        const oldLogoPublicId = company?.logo?.publicId;
        let nextLogo = company?.logo || undefined;
        let logoChanged = false;

        if (req.file) {
            try {
                const uploaded = await uploadCompanyLogo(req.file);
                nextLogo = { url: uploaded.secure_url, publicId: uploaded.public_id };
                logoChanged = true;
            } catch (error) {
                return res.status(error.status || 500).json({
                    success: false,
                    message: error.message || "Could not upload company logo",
                });
            }
        } else if (removeLogo) {
            nextLogo = undefined;
            logoChanged = true;
        }

        try {
            if (!company) {
                company = await CompanyProfile.create({
                    key: "default",
                    name,
                    address: addressClean,
                    location,
                    attendanceRangeMeters,
                    officeTimings,
                    updatedBy: req.user._id,
                    ...(nextLogo ? { logo: nextLogo } : {}),
                });
            } else {
                company.name = name;
                company.address = addressClean;
                company.location = location;
                company.attendanceRangeMeters = attendanceRangeMeters;
                company.officeTimings = officeTimings;
                company.updatedBy = req.user._id;
                if (logoChanged) {
                    company.logo = nextLogo || undefined;
                }
                await company.save();
            }
        } catch (error) {
            if (logoChanged && nextLogo?.publicId) await destroyCloudinaryFile(nextLogo.publicId);
            throw error;
        }

        if (logoChanged && oldLogoPublicId && oldLogoPublicId !== nextLogo?.publicId) {
            await destroyCloudinaryFile(oldLogoPublicId);
        }

        res.status(200).json({
            success: true,
            message: "Company profile saved successfully",
            data: serializeCompany(company),
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getCompanyProfile,
    updateCompanyProfile,
};
