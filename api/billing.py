import math
from typing import Iterable, Optional
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func, or_
import models

LESSONS_PER_MONTH = 8


def _is_deleted(obj) -> bool:
    if not obj:
        return True
    if getattr(obj, "is_deleted", 0) == 1:
        return True
    st = (getattr(obj, "status", "") or "").strip().lower()
    return "ջնջված" in st


def _calc_billed_months(lessons: int, max_course_lessons: int) -> int:
    """
    Monthly billing trigger (8 lessons = 1 month):
    - 0 lessons -> 0 months charged
    - 1..7 lessons -> 1st month charged
    - 8..15 lessons -> 2nd month charged (turns red right when 8 lessons complete if unpaid)
    - 16..23 lessons -> 3rd month charged, etc.
    If the course has allocated total_lessons > 0, billing stops at ceil(total_lessons / 8) months
    so extra lessons beyond the allocated course duration are never charged to students.
    """
    if lessons <= 0:
        return 0
    months = (lessons // LESSONS_PER_MONTH) + 1
    if max_course_lessons > 0:
        max_months = math.ceil(max_course_lessons / LESSONS_PER_MONTH)
        months = min(months, max_months)
    return months


def apply_monthly_billing_to_students(db: Session, students: Iterable[models.Student]):
    """
    Compute monthly student billing & course-capped lessons in batch (no N+1 queries).
    Instructors continue to be paid per every conducted group lesson independently.
    """
    student_list = [s for s in students if s is not None]
    if not student_list:
        return student_list

    student_ids = [s.id for s in student_list if getattr(s, "id", None) is not None]
    if not student_ids:
        return student_list

    # 1. Batch-fetch active (non-deleted) payments sum per student
    pay_rows = (
        db.query(models.Payment.student_id, func.coalesce(func.sum(models.Payment.amount), 0))
        .filter(
            models.Payment.student_id.in_(student_ids),
            or_(models.Payment.is_deleted == 0, models.Payment.is_deleted == None),
            or_(models.Payment.status == None, ~models.Payment.status.ilike("%ջնջված%")),
        )
        .group_by(models.Payment.student_id)
        .all()
    )
    paid_map = {sid: int(total or 0) for sid, total in pay_rows}

    # 2. Batch-fetch active group links + groups + courses for these students
    link_rows = (
        db.query(models.StudentGroupLink, models.Group, models.Course)
        .join(models.Group, models.StudentGroupLink.group_id == models.Group.id)
        .outerjoin(models.Course, models.Group.course_id == models.Course.id)
        .filter(
            models.StudentGroupLink.student_id.in_(student_ids),
            or_(models.Group.is_deleted == 0, models.Group.is_deleted == None),
            or_(models.Group.status == None, ~models.Group.status.ilike("%ջնջված%")),
        )
        .all()
    )
    links_by_student: dict[int, list] = {}
    for link, grp, course in link_rows:
        links_by_student.setdefault(link.student_id, []).append((link, grp, course))

    # 3. Fetch non-deleted courses by title as fallback for students without active groups
    all_courses = (
        db.query(models.Course)
        .filter(
            or_(models.Course.is_deleted == 0, models.Course.is_deleted == None),
            or_(models.Course.status == None, ~models.Course.status.ilike("%ջնջված%")),
        )
        .all()
    )
    course_lessons_by_title = {
        (c.title or "").strip().lower(): int(c.total_lessons or 0)
        for c in all_courses
        if (c.title or "").strip()
    }

    for st in student_list:
        total_paid = paid_map.get(st.id, 0)

        raw_fee = int(st.monthly_fee or 0)
        disc = int(st.discount_percent or 0)
        if disc > 0:
            effective_monthly_fee = int(round(raw_fee * (1.0 - disc / 100.0)))
        else:
            effective_monthly_fee = raw_fee
        gift_card = int(st.gift_card or 0)

        st_links = links_by_student.get(st.id, [])
        group_details = []
        group_names = []
        total_group_student_lessons = 0
        total_group_billed_months = 0
        total_group_max_lessons = 0
        total_group_max_months = 0

        for link, grp, course in st_links:
            raw_grp_lessons = int(grp.conducted_lessons or 0)
            init_lessons = int(link.initial_lessons or 0)
            course_total = int(course.total_lessons or 0) if (course and not _is_deleted(course)) else 0

            # Stop student lesson/billing counting once the course's allocated lessons finish
            capped_grp_lessons = min(raw_grp_lessons, course_total) if course_total > 0 else raw_grp_lessons
            st_attended = max(0, capped_grp_lessons - init_lessons)
            st_allocated = max(0, course_total - init_lessons) if course_total > 0 else 0

            grp_billed = _calc_billed_months(st_attended, st_allocated)
            grp_max_m = math.ceil(st_allocated / LESSONS_PER_MONTH) if st_allocated > 0 else 0

            total_group_student_lessons += st_attended
            total_group_billed_months += grp_billed
            total_group_max_lessons += st_allocated
            total_group_max_months += grp_max_m

            c_title = course.title if course else None
            g_label = grp.name if (grp.name and grp.name.strip()) else (c_title or f"Խումբ #{grp.id}")
            group_names.append(g_label)

            group_details.append({
                "group_id": grp.id,
                "group_name": grp.name or "",
                "course_title": c_title,
                "days": grp.days,
                "start_time": grp.start_time,
                "end_time": grp.end_time,
                "group_conducted_lessons": raw_grp_lessons,
                "initial_lessons": init_lessons,
                "student_attended_lessons": st_attended,
            })

        # Fallback course cap from student.course_direction if no active group has total_lessons
        fallback_cap = course_lessons_by_title.get((st.course_direction or "").strip().lower(), 0)

        if st.custom_lessons_attended is not None:
            manual_lessons = max(0, int(st.custom_lessons_attended))
            cap_lessons = total_group_max_lessons if total_group_max_lessons > 0 else fallback_cap
            billable_lessons = min(manual_lessons, cap_lessons) if cap_lessons > 0 else manual_lessons
            total_lessons_attended = billable_lessons
            billed_months = _calc_billed_months(billable_lessons, cap_lessons)
            max_course_lessons = cap_lessons
            max_months = math.ceil(cap_lessons / LESSONS_PER_MONTH) if cap_lessons > 0 else 0
        else:
            total_lessons_attended = total_group_student_lessons
            billed_months = total_group_billed_months
            max_course_lessons = total_group_max_lessons if total_group_max_lessons > 0 else fallback_cap
            max_months = (
                total_group_max_months
                if total_group_max_months > 0
                else (math.ceil(fallback_cap / LESSONS_PER_MONTH) if fallback_cap > 0 else 0)
            )

        if billed_months > 0:
            gross_charged = billed_months * effective_monthly_fee
            total_charged = max(0, gross_charged - gift_card)
        else:
            total_charged = 0

        balance = total_paid - total_charged
        lesson_cost = int(round(effective_monthly_fee / LESSONS_PER_MONTH)) if effective_monthly_fee > 0 else 0
        course_billing_completed = bool(max_course_lessons > 0 and total_lessons_attended >= max_course_lessons)

        st.total_paid = total_paid
        st.total_charged = total_charged
        st.total_lessons_attended = total_lessons_attended
        st.lesson_cost = lesson_cost
        st.effective_monthly_fee = effective_monthly_fee
        st.billed_months = billed_months
        st.max_months = max_months
        st.max_course_lessons = max_course_lessons
        st.course_billing_completed = course_billing_completed
        st.balance = balance
        st.group_names = group_names
        st.student_groups = group_details

    return student_list


def apply_monthly_billing_to_groups(db: Session, groups: Iterable[models.Group]):
    all_students = []
    for g in groups:
        if g and getattr(g, "students", None):
            all_students.extend(g.students)
    if all_students:
        # Deduplicate by object id while preserving all ORM instances
        apply_monthly_billing_to_students(db, all_students)
    return groups


def get_debtors_monthly(
    db: Session,
    course_direction: Optional[str] = None,
    search: Optional[str] = None,
):
    query = (
        db.query(models.Student)
        .options(selectinload(models.Student.payments))
        .filter(
            or_(models.Student.is_deleted == 0, models.Student.is_deleted == None),
            or_(models.Student.status == None, ~models.Student.status.ilike("%ջնջված%")),
        )
    )
    if course_direction and course_direction != "all":
        query = query.filter(models.Student.course_direction == course_direction)
    if search and search.strip():
        q = f"%{search.strip()}%"
        query = query.filter(
            or_(
                models.Student.full_name.ilike(q),
                models.Student.phone.ilike(q),
                models.Student.email.ilike(q),
            )
        )

    students = query.all()
    apply_monthly_billing_to_students(db, students)

    debtors = [s for s in students if (getattr(s, "balance", 0) or 0) < 0]
    debtors.sort(key=lambda s: getattr(s, "balance", 0) or 0)

    total_debt_amount = sum(abs(int(getattr(s, "balance", 0) or 0)) for s in debtors)
    return {
        "total_debtors": len(debtors),
        "total_debt_amount": total_debt_amount,
        "items": debtors,
    }
