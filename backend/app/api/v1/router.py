from fastapi import APIRouter

from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.complaints import router as complaints_router
from app.api.v1.endpoints.departments import router as departments_router
from app.api.v1.endpoints.users import router as users_router
from app.api.v1.endpoints.staff import router as staff_router
from app.api.v1.endpoints.staff_residences import router as staff_residences_router
from app.api.v1.endpoints.staff_scope import router as staff_scope_router
from app.api.v1.endpoints.locations import router as locations_router
from app.api.v1.endpoints.feeds import router as feeds_router
from app.api.v1.endpoints.hmc import router as hmc_router
from app.api.v1.endpoints.coverage import router as coverage_router
from app.api.v1.endpoints.admin_metrics import router as admin_metrics_router
from app.api.v1.endpoints.admin_staff import router as admin_staff_router
from app.api.v1.endpoints.admin_complaints import router as admin_complaints_router
from app.api.v1.endpoints.comments import owner_router as comments_owner_router
from app.api.v1.endpoints.comments import staff_router as comments_staff_router
from app.api.v1.endpoints.hmc_member import groups_router as hmc_groups_router, member_router as hmc_member_router
from app.api.v1.endpoints.admin_signup_codes import router as admin_signup_codes_router
from app.api.v1.endpoints.feedback import router as feedback_router

api_v1_router = APIRouter()

api_v1_router.include_router(auth_router)
api_v1_router.include_router(users_router)
api_v1_router.include_router(departments_router)
api_v1_router.include_router(complaints_router)
api_v1_router.include_router(staff_router)
api_v1_router.include_router(staff_residences_router)
api_v1_router.include_router(staff_scope_router)
api_v1_router.include_router(locations_router)
api_v1_router.include_router(feeds_router)
api_v1_router.include_router(hmc_router)
api_v1_router.include_router(coverage_router)
api_v1_router.include_router(admin_metrics_router)
api_v1_router.include_router(admin_staff_router)
api_v1_router.include_router(admin_complaints_router)
api_v1_router.include_router(comments_owner_router)
api_v1_router.include_router(comments_staff_router)
api_v1_router.include_router(hmc_member_router)
api_v1_router.include_router(hmc_groups_router)
api_v1_router.include_router(admin_signup_codes_router)
api_v1_router.include_router(feedback_router)
