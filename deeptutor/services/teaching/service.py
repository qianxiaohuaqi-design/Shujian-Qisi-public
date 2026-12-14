from .repository import BaseService
from .courses import CoursesMixin
from .resources import ResourcesMixin
from .activities import ActivitiesMixin
from .analytics import AnalyticsMixin
from .publications import PublicationsMixin


class TeachingService(
    CoursesMixin, ResourcesMixin, ActivitiesMixin, AnalyticsMixin, PublicationsMixin, BaseService
):
    pass
