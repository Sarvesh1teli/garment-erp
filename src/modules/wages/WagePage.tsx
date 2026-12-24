import { BomMaster } from '../../shared/BomMaster';
import { displayDate } from '../../shared/dateDisplay';
import { FabricConsumptionMaster } from '../../shared/FabricConsumptionViews';
import { useJobWork } from '../../shared/JobWorkContext';

import { operationCompleted, operationAvailable, jobStatus } from '../../shared/productionJobs';

import { createPortal } from 'react-dom';

import { advanceUsedInSalary } from '../../shared/advanceProtection';

import { SalarySmsAction } from '../../shared/GarmentReceiptSmsActions';
import { VoiceWorkEntryButton } from '../../shared/VoiceWorkEntryButton';
import { AllStaffWorkEntryGrid } from './AllStaffWorkEntryGrid';
import { SmsComposerModal, type SmsDraft } from '../../shared/SmsComposerModal';
import { formatSalarySms, sendSmsViaGateway, type SmsLanguage } from '../../shared/sms';

import { GarmentTypesMaster, useGarmentTypes } from '../../shared/GarmentTypes';
import { useGarmentUnit } from '../../shared/GarmentUnitContext';

import { useEffect, useMemo, useRef, useState } from 'react';

import { AlertTriangle, BarChart3, Calculator, CheckCircle2, ClipboardList, Clock, Download, Eye, MessageSquare, Pencil, Plus, Printer, ReceiptText, RotateCcw, Save, Search, Settings, Tag, Trash2, Upload, WalletCards, X } from 'lucide-react';

import type React from 'react';

import type { AdvanceEntry, AttendanceEntry, Employee, GarmentPrice, GarmentUnitSettings, LeaveDeductionMode, OvertimeEntry, SalaryPayment, WorkEntry, WorkType } from '../../shared/types';
import { defaultGarmentPrices, defaultGarmentUnitSettings, defaultWorkTypes } from '../../shared/defaults';

import { CompanyPrintHeader, PrintPreview, SalaryPrintFooter, SalaryPrintHeader, Stats, Table } from '../../shared/ui';

import { compareStaffOrder, inRange, money, useStoredState, workTypeCode } from '../../shared/utils';
import { StaffWorkPaySummary } from './StaffWorkPaySummary';
import { DailyWorkSheetPanel } from './DailyWorkSheetPanel';
import { AttachmentPreviewModal, readAndCompressAttachment, type AttachmentData } from '../../shared/attachmentUtils';
import { exportWorkTypesToExcel, extractWorkRatesFromImage, isSpreadsheetFile, parseWorkRatesFromSpreadsheet, readImageOrPdfToDataUrl } from '../../shared/workRateImageImport';
import { getStoredGeminiApiKey, setStoredGeminiApiKey } from '../../shared/voiceWorkEntry';



import type { CompanySettings } from '../settings/SettingsPage';
import { deleteSalaryPayment, verifyMaster } from '../../shared/api';

export function WagePage({allowReports=true,mastersOnly=false,employees,workTypes,setWorkTypes,advances,setAdvances,workEntries,setWorkEntries,workTypeHistory,setWorkTypeHistory,salaryHistory,setSalaryHistory,attendance,company,unitSettings=defaultGarmentUnitSettings,garmentPrices:propGarmentPrices,setGarmentPrices:propSetGarmentPrices}:{allowReports?:boolean;mastersOnly?:boolean;employees:Employee[];workTypes:WorkType[];setWorkTypes:React.Dispatch<React.SetStateAction<WorkType[]>>;advances:AdvanceEntry[];setAdvances:React.Dispatch<React.SetStateAction<AdvanceEntry[]>>;workEntries:WorkEntry[];setWorkEntries:React.Dispatch<React.SetStateAction<WorkEntry[]>>;workTypeHistory:string[][];setWorkTypeHistory:React.Dispatch<React.SetStateAction<string[][]>>;salaryHistory:SalaryPayment[];setSalaryHistory:React.Dispatch<React.SetStateAction<SalaryPayment[]>>;attendance?:AttendanceEntry[];company:CompanySettings;unitSettings?:GarmentUnitSettings;garmentPrices?:GarmentPrice[];setGarmentPrices?:React.Dispatch<React.SetStateAction<GarmentPrice[]>>}){

  const [from,setFrom]=useState(()=>{const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`});

  const [to,setTo]=useState(()=>new Date().toISOString().slice(0,10));

  const [periodCustom,setPeriodCustom]=useState(false);

  const [employeeId,setEmployeeId]=useState('');

  const [recover,setRecover]=useState(0);

  const [roundOffAdjustment,setRoundOffAdjustment]=useState(0);

  const [mode,setMode]=useState<'Cash'|'UPI'|'Bank'>('Cash');

  const [wageTab,setWageTab]=useState<'work'|'advance'|'salary'|'history'|'masters'|'reports'>(mastersOnly?'masters':'work');

  const [masterSubTab,setMasterSubTab]=useState<'work-type'|'rate-history'|'garment-price'|'garment-types'|'fabric-consumption'|'bom'>('work-type');

  const [storedGarmentPrices,setStoredGarmentPrices]=useStoredState<GarmentPrice[]>('garment-prices',defaultGarmentPrices);

  const garmentPrices=propGarmentPrices??storedGarmentPrices;

  const setGarmentPrices=propSetGarmentPrices??setStoredGarmentPrices;

  const [garmentPricePage,setGarmentPricePage]=useState(1);

  const [garmentPricePageSize,setGarmentPricePageSize]=useState(10);

  const [garmentPriceSearch,setGarmentPriceSearch]=useState('');

  const [priceGender,setPriceGender]=useState('All'),[priceSize,setPriceSize]=useState('All');

  const [garmentPriceFilterGarment,setGarmentPriceFilterGarment]=useState('All');

  const [garmentPriceFilterQuality,setGarmentPriceFilterQuality]=useState('All');

  const catalog=useGarmentTypes();

  const [newGarmentPrice,setNewGarmentPrice]=useState<Omit<GarmentPrice,'id'>>({gender:'Common',status:'Active',quality:'Standard',garmentType:'Shirt',size:'28',price:0,remarks:''});

  const [editingPriceId,setEditingPriceId]=useState<string|null>(null);

  const [editGarmentPriceDraft,setEditGarmentPriceDraft]=useState<GarmentPrice|null>(null);

  const [garmentPriceSuccess,setGarmentPriceSuccess]=useState('');

  const [workTypePage,setWorkTypePage]=useState(1);

  const [workTypeSearch,setWorkTypeSearch]=useState('');
  const [workTypeStatus,setWorkTypeStatus]=useState('');
  const [workTypePageSize,setWorkTypePageSize]=useState(10);

  const [workReportPage,setWorkReportPage]=useState(1);

  const [workReportPageSize,setWorkReportPageSize]=useState(10);

  const [summaryPage,setSummaryPage]=useState(1);

  const [summaryPageSize,setSummaryPageSize]=useState(10);

  const [breakdownPage,setBreakdownPage]=useState(1);

  const [breakdownPageSize,setBreakdownPageSize]=useState(10);

  const [lastGeneratedSalary,setLastGeneratedSalary]=useState<SalaryPayment|null>(null);

  const [salarySaved,setSalarySaved]=useState(false);

  const [confirmRecordAgain,setConfirmRecordAgain]=useState(false);

  const [salaryDeleted,setSalaryDeleted]=useState('');

  const [deleteTarget,setDeleteTarget]=useState<SalaryPayment|null>(null);

  const [masterAuth,setMasterAuth]=useState({username:'',password:''});

  const [masterError,setMasterError]=useState('');

  const [masterBusy,setMasterBusy]=useState(false);

  const [payProof,setPayProof]=useState<{dataUrl:string;name:string}|null>(null);
  const [payProofError,setPayProofError]=useState('');
  const [salaryPreviewProof,setSalaryPreviewProof]=useState<AttachmentData|null>(null);
  const payLock=useRef(false);
  const payModalSnapshotRef=useRef<{leaveDays:number;leaveDeductionMode:LeaveDeductionMode;manualDeduction:number;recover:number;roundOffAdjustment:number;mode:'Cash'|'UPI'|'Bank';dailyWorkedDaysOverride:number|null}|null>(null);
  const openPayModal=()=>{
    payModalSnapshotRef.current={leaveDays,leaveDeductionMode,manualDeduction,recover,roundOffAdjustment,mode,dailyWorkedDaysOverride};
    setPayModalDate(new Date().toISOString().slice(0,10));
    setPayModalRemarks('');
    setPayModalSms(false);
    setPayProof(null);
    setPayProofError('');
    setPayModalOpen(true);
  };
  const cancelPayModal=()=>{
    const snap=payModalSnapshotRef.current;
    if(snap){
      setLeaveDays(snap.leaveDays);
      setLeaveDeductionMode(snap.leaveDeductionMode);
      setManualDeduction(snap.manualDeduction);
      setRecover(snap.recover);
      setRoundOffAdjustment(snap.roundOffAdjustment);
      setMode(snap.mode);
      setDailyWorkedDaysOverride(snap.dailyWorkedDaysOverride);
      payModalSnapshotRef.current=null;
    }
    setPayProof(null);
    setPayProofError('');
    setPayModalOpen(false);
  };

  const [workTypeDrafts,setWorkTypeDrafts]=useState<Record<string,WorkType>>({});

  const [menuPos,setMenuPos]=useState<{key:string;x:number;y:number}|null>(null);

  const [viewEntry,setViewEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [editEntry,setEditEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [editForm,setEditForm]=useState<{date:string;workTypeId:string;quantity:number;remarks:string}|null>(null);

  const [deleteEntry,setDeleteEntry]=useState<(WorkEntry&{workType:WorkType;amount:number})|null>(null);

  const [showAddWorkType,setShowAddWorkType]=useState(false);
  useEffect(()=>{if(!showAddWorkType)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setShowAddWorkType(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[showAddWorkType]);
  const emptyWorkType=()=>({key:crypto.randomUUID(),code:'',name:'',rate:0,unit:'piece',status:'Active' as 'Active'|'Inactive'});
  const [newWorkTypes,setNewWorkTypes]=useState(()=>[emptyWorkType()]);
  const [workTypeAddError,setWorkTypeAddError]=useState('');
  const updateNewWorkType=(key:string,patch:Partial<ReturnType<typeof emptyWorkType>>)=>{setNewWorkTypes(rows=>rows.map(row=>row.key===key?{...row,...patch}:row));setWorkTypeAddError('')};

  const [confirmAdvanceDelete,setConfirmAdvanceDelete]=useState<AdvanceEntry|null>(null);

  const [advanceModal,setAdvanceModal]=useState<'add'|'edit'|'view'|null>(null);

  const [advanceEditId,setAdvanceEditId]=useState<string|null>(null),[advanceAction,setAdvanceAction]=useState<string|null>(null),[advanceMenuPos,setAdvanceMenuPos]=useState({top:0,left:0}),[advanceNotice,setAdvanceNotice]=useState('');

  const [advanceForm,setAdvanceForm]=useState({date:new Date().toISOString().slice(0,10),employeeId:'',amount:0,mode:'Cash' as 'Cash'|'UPI'|'Bank',remarks:''});

  const jobWork=useJobWork();

  const [workSubTab,setWorkSubTab]=useState<'entry'|'history'|'overtime'|'summary'|'sheet'>('entry');
  const [workEntryMode,setWorkEntryMode]=useState<'grid'|'single'>('grid');
  const [salarySubTab,setSalarySubTab]=useState<'individual'|'payable'>('payable');
  const [workLinkMessage,setWorkLinkMessage]=useState('');
  const [correctionReason,setCorrectionReason]=useState('');
  const linkedSave=useRef<object|null>(null);

  type WorkRowDraft={key:string;workTypeId:string;quantity:number;remarks:string};
  type OtDraft={hours:number;hourlyRate:number;remarks:string};
  type StaffWorkCardDraft={key:string;date:string;employeeId:string;jobId:string;operationId:string;rows:WorkRowDraft[];otDraft:OtDraft|null};
  const emptyWorkRow=(workTypeId=''):WorkRowDraft=>({key:crypto.randomUUID(),workTypeId,quantity:0,remarks:''});
  const emptyStaffWorkCard=(date=new Date().toISOString().slice(0,10)):StaffWorkCardDraft=>({key:crypto.randomUUID(),date,employeeId:'',jobId:'',operationId:'',rows:[emptyWorkRow()],otDraft:null});
  const [staffWorkCards,setStaffWorkCards]=useState<StaffWorkCardDraft[]>(()=>[emptyStaffWorkCard()]);
  const [workSavedPopup,setWorkSavedPopup]=useState<{date:string;employeeName:string;rows:{workType:string;qty:number;rate:number;amount:number;remarks:string}[]}|null>(null);
  const [masterConfirm,setMasterConfirm]=useState<{title:string;message:string;confirmLabel?:string;danger?:boolean;onConfirm?:()=>void}|null>(null);

  const [showSalaryPrint,setShowSalaryPrint]=useState(false);

  const [showWorkBreakdown,setShowWorkBreakdown]=useState(false);

  const [showWorkBreakdownPrint,setShowWorkBreakdownPrint]=useState(false);

  const [printReportIndex,setPrintReportIndex]=useState<number|null>(null);

  const [breakdownShowRate,setBreakdownShowRate]=useState(true);

  const [viewHistory,setViewHistory]=useState<SalaryPayment|null>(null);
  const [viewHistoryBreakdown,setViewHistoryBreakdown]=useState<SalaryPayment|null>(null);

  const [leaveDays,setLeaveDays]=useState(0);
  const [dailyWorkedDaysOverride,setDailyWorkedDaysOverride]=useState<number|null>(null);
  const [fixedCountMode,setFixedCountMode]=useState<'absent'|'present'>('absent');

  const [leaveDeductionMode,setLeaveDeductionMode]=useState<LeaveDeductionMode>('None');

  const [deductAbsent,setDeductAbsent]=useState(true);

  const [deductLeave,setDeductLeave]=useState(true);

  const [manualDeduction,setManualDeduction]=useState(0);

  const [showSalaryPayment,setShowSalaryPayment]=useState(false);
  const [payModalOpen,setPayModalOpen]=useState(false);
  const [payModalDate,setPayModalDate]=useState(()=>new Date().toISOString().slice(0,10));
  const [payModalRemarks,setPayModalRemarks]=useState('');
  const [payModalSms,setPayModalSms]=useState(false);

  const [openHistoryAction,setOpenHistoryAction]=useState<string|null>(null);

  const [historyDropdownPos,setHistoryDropdownPos]=useState<{top:number;left:number}|null>(null);

  const [salarySmsTarget,setSalarySmsTarget]=useState<{referenceId:string;name:string;phone:string;from:string;to:string;gross:number;recover:number;roundOffAdjustment?:number;netPayable:number;mode:string}|null>(null);
  const [salarySmsDraft,setSalarySmsDraft]=useState<SmsDraft|null>(null);
  const [salarySmsLang,setSalarySmsLang]=useState<SmsLanguage>('english');
  const [salarySmsSending,setSalarySmsSending]=useState(false);
  const [salarySmsNotice,setSalarySmsNotice]=useState('');

  const openExternalSalarySms=(empId:string,slip?:SalaryPayment,summary?:{gross:number;advance:number;alreadyPaid:number;payable:number})=>{
    const emp=employees.find(e=>e.id===empId);
    const name=emp?.name||empId;
    const phone=emp?.mobile&&emp.mobile!=='-'?emp.mobile:'';
    const target=slip
      ? {referenceId:slip.id,name,phone,from:slip.from,to:slip.to,gross:slip.gross,recover:slip.recover,roundOffAdjustment:slip.roundOffAdjustment,netPayable:slip.netPayable,mode:slip.mode}
      : {referenceId:`${empId}:${from}:${to}`,name,phone,from,to,gross:summary?.gross??0,recover:0,netPayable:summary?.payable??0,mode};
    setSalarySmsTarget(target);
    setSalarySmsNotice('');
    setSalarySmsDraft({
      recipientName:target.name,
      recipientPhone:target.phone,
      title:slip?slip.id:`${target.name} Salary`,
      message:formatSalarySms({employeeName:target.name,from:target.from,to:target.to,gross:target.gross,recover:target.recover,roundOffAdjustment:target.roundOffAdjustment,netPayable:target.netPayable,mode:target.mode,companyName:company.name,language:salarySmsLang}),
    });
  };
  const sendExternalSalarySms=async()=>{
    if(!salarySmsDraft||!salarySmsTarget)return;
    setSalarySmsSending(true);
    setSalarySmsNotice('');
    const result=await sendSmsViaGateway({...salarySmsDraft,referenceType:'salary',referenceId:salarySmsTarget.referenceId});
    setSalarySmsSending(false);
    setSalarySmsNotice(result.message);
    if(result.ok){setSalarySmsDraft(null);setSalarySmsTarget(null);}
  };

  const [openPriceAction,setOpenPriceAction]=useState<string|null>(null);

  const [priceDropdownPos,setPriceDropdownPos]=useState<{top:number;left:number}|null>(null);

  const [viewPrice,setViewPrice]=useState<GarmentPrice|null>(null);
  const [overtimeEntries,setOvertimeEntries]=useStoredState<OvertimeEntry[]>('garment-overtime-entries',[]);
  type OtModalRow={key:string;date:string;employeeId:string;hours:number;hourlyRate:number;remarks:string};
  const [otModalRows,setOtModalRows]=useState<OtModalRow[]|null>(null);
  const [otError,setOtError]=useState<string|null>(null);
  const [editOt,setEditOt]=useState<OvertimeEntry|null>(null);
  const [deleteOt,setDeleteOt]=useState<OvertimeEntry|null>(null);
  const multiUnit=Boolean(unitSettings.enabled&&unitSettings.units.length>0);
  const { activeUnit } = useGarmentUnit();
  const [garmentUnitFilter,setGarmentUnitFilter]=useState(()=>activeUnit==='__common__'?'__unassigned__':(activeUnit||'All'));
  useEffect(()=>{const mapped=activeUnit==='__common__'?'__unassigned__':(activeUnit||'All');setGarmentUnitFilter(mapped);if(employeeId){const cur=employees.find(x=>x.id===employeeId);const ok=mapped==='All'||(mapped==='__unassigned__'?!cur?.unit:cur?.unit===mapped);if(!ok)setEmployeeId('');}},[activeUnit]);
  const [workProtectedNotice,setWorkProtectedNotice]=useState<{title:string;message:string}|null>(null);
  const [salaryTypeFilter,setSalaryTypeFilter]=useState<'All'|'Piece Rate'|'Daily Wage'|'Fixed Monthly'>('All');
  const [otModalSalaryType,setOtModalSalaryType]=useState<'All'|'Piece Rate'|'Daily Wage'|'Fixed Monthly'>('All');
  const normalizeSalaryType=(raw?:string):'Piece Rate'|'Daily Wage'|'Fixed Monthly'=>{const s=(raw||'').toLowerCase();if(s.includes('month')||s.includes('fixed'))return 'Fixed Monthly';if(s.includes('daily')||s.includes('wage'))return 'Daily Wage';return 'Piece Rate';};
  const [employeeSearch,setEmployeeSearch]=useState('');
  const matchesSalaryType=(empId:string)=>salaryTypeFilter==='All'||normalizeSalaryType(employees.find(e=>e.id===empId)?.salaryType)===salaryTypeFilter;
  const paidSlipForEntry=(empId:string,date:string)=>salaryHistory.find(s=>s.employeeId===empId&&s.from<=date&&date<=s.to);
  const matchesUnit=(empId:string,recordUnit?:string)=>{
    if(!multiUnit||garmentUnitFilter==='All')return true;
    const empUnit=recordUnit??employees.find(e=>e.id===empId)?.unit;
    if(garmentUnitFilter==='__unassigned__')return !empUnit;
    return empUnit===garmentUnitFilter;
  };
  const unitFilteredEmployees=useMemo(()=>employees.filter(e=>matchesUnit(e.id,e.unit)&&matchesSalaryType(e.id)).sort(compareStaffOrder),[employees,multiUnit,garmentUnitFilter,salaryTypeFilter]);



  useEffect(()=>{

    const handleClose=()=>{

      setOpenHistoryAction(null);

      setHistoryDropdownPos(null);

      setOpenPriceAction(null);

      setPriceDropdownPos(null);

    };

    window.addEventListener('click',handleClose);

    window.addEventListener('scroll',handleClose,true);

    return ()=>{

      window.removeEventListener('click',handleClose);

      window.removeEventListener('scroll',handleClose,true);

    };

  },[]);

  

  const selectedEmp=employees.find(e=>e.id===employeeId);

  const salaryType=selectedEmp?.salaryType||'Piece Rate';



  // Auto-sync attendance absent days when employee, date range, or attendance changes

  useEffect(()=>{
    if(!payModalSnapshotRef.current){
      setDailyWorkedDaysOverride(null);
      setFixedCountMode('absent');
    }
    if(!employeeId||salaryType!=='Fixed Monthly'||payModalSnapshotRef.current)return;

    const periodAttendance=(attendance||[]).filter(a=>a.employeeId===employeeId&&inRange(a.date,from,to));

    const absentDays=periodAttendance.filter(a=>a.status==='Absent'||a.status==='Leave').length;

    const halfDays=periodAttendance.filter(a=>a.status==='Half Day').length*0.5;

    const totalAbsences=absentDays+halfDays;

    setLeaveDays(totalAbsences);

    if(totalAbsences>0){

      setLeaveDeductionMode('Auto');

    }

  },[employeeId,from,to,attendance,salaryType]);



  const employee=employees.find(e=>e.id===employeeId)||{id:'',name:'No staff selected',mobile:'',address:'',joiningDate:'',type:'Labour',status:'Active'};

  const activeStaff=employees.filter(e=>e.status==='Active'&&matchesUnit(e.id,e.unit)).sort(compareStaffOrder);
  const filteredActiveStaff=activeStaff.filter(e=>{
    if(!matchesSalaryType(e.id))return false;
    const q=employeeSearch.trim().toLowerCase();
    if(q&&!e.name.toLowerCase().includes(q)&&!e.id.toLowerCase().includes(q)&&!(e.type||'').toLowerCase().includes(q))return false;
    return true;
  });

  const activeWorkTypes=workTypes.filter(w=>w.status==='Active');

  useEffect(()=>{setStaffWorkCards(cards=>cards.map((c,i)=>i===0?{...c,employeeId}:c));setAdvanceForm(form=>({...form,employeeId}))},[employeeId]);

  const periodWork=workEntries.filter(w=>(!employeeId||w.employeeId===employeeId)&&matchesUnit(w.employeeId)&&matchesSalaryType(w.employeeId)&&inRange(w.date,from,to));

  const workRows=periodWork.map(w=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId)!;return {...w,workType:{...wt,rate:w.rateSnapshot??wt.rate},amount:w.quantity*(w.rateSnapshot??wt.rate)}});

  const summary=useMemo(()=>workTypes.map(wt=>{const rows=workRows.filter(w=>w.workTypeId===wt.id);const qty=rows.reduce((a,b)=>a+b.quantity,0);return {name:`${workTypeCode(wt)} - ${wt.name}`,qty,rate:rows[0]?.workType.rate??wt.rate,mixed:new Set(rows.map(row=>row.workType.rate)).size>1,amount:rows.reduce((total,row)=>total+row.amount,0)}}).filter(x=>x.qty>0),[workTypes,workRows]);

  const updateWorkTypeDraft=(workType:WorkType,changes:Partial<WorkType>)=>setWorkTypeDrafts(current=>{const base=current[workType.id]||workType;return {...current,[workType.id]:{...base,...changes,rate:changes.rate===undefined?base.rate:Number(changes.rate)}}});

  const clearWorkTypeDraft=(id:string)=>setWorkTypeDrafts(current=>{const next={...current};delete next[id];return next});

  const [rateChangeConfirm,setRateChangeConfirm]=useState<{id:string;original:WorkType;clean:WorkType;changed:string[];unpaidCount:number}|null>(null);
  const [updateUnpaidOnRateChange,setUpdateUnpaidOnRateChange]=useState(false);
  const isWorkEntryPaid=(entry:WorkEntry)=>salaryHistory.some(s=>s.employeeId===entry.employeeId&&s.from<=entry.date&&entry.date<=s.to);
  const applyWorkTypeSave=(id:string,original:WorkType,clean:WorkType,changed:string[],updateUnpaid:boolean)=>{
    if(changed.length){
      setWorkTypes(current=>current.map(w=>w.id===id?clean:w));
      setWorkTypeHistory(history=>[[new Date().toLocaleString(),`${workTypeCode(original)} - ${original.name}`,changed.join(', '),money(Number(original.rate)),money(Number(clean.rate)),clean.status],...history]);
      if(Number(original.rate)!==Number(clean.rate)){
        setWorkEntries(current=>current.map(entry=>{
          if(entry.workTypeId!==id)return entry;
          const paid=isWorkEntryPaid(entry);
          if(updateUnpaid&&!paid)return {...entry,rateSnapshot:clean.rate};
          return entry.rateSnapshot===undefined?{...entry,rateSnapshot:original.rate}:entry;
        }));
      }
    }
    clearWorkTypeDraft(id);
  };
  const saveWorkType=(id:string)=>{
    const draft=workTypeDrafts[id];
    const original=workTypes.find(w=>w.id===id);
    if(!draft||!original||!draft.name.trim())return;
    const clean={...draft,name:draft.name.trim(),code:String(draft.code||'').trim(),unit:String(draft.unit||'piece').trim(),rate:Number(draft.rate)||0};
    const changed=['name','code','rate','unit','status'].filter(key=>String(original[key as keyof WorkType]??'')!==String(clean[key as keyof WorkType]??''));
    if(Number(original.rate)!==Number(clean.rate)){
      const unpaidCount=workEntries.filter(entry=>entry.workTypeId===id&&!isWorkEntryPaid(entry)).length;
      setUpdateUnpaidOnRateChange(false);
      setRateChangeConfirm({id,original,clean,changed,unpaidCount});
      return;
    }
    applyWorkTypeSave(id,original,clean,changed,false);
  };

  const deleteWorkType=(workType:WorkType)=>{const usedCount=workEntries.filter(entry=>entry.workTypeId===workType.id).length;if(usedCount){setMasterConfirm({title:'Cannot Delete Work Type',message:`${workTypeCode(workType)} - ${workType.name} is used in ${usedCount} daily work entr${usedCount===1?'y':'ies'}. Please mark it Inactive instead of deleting.`});return}setMasterConfirm({title:'Delete Work Type?',message:`Delete work type ${workTypeCode(workType)} - ${workType.name}?`,confirmLabel:'Delete',danger:true,onConfirm:()=>{setWorkTypes(current=>current.filter(w=>w.id!==workType.id));clearWorkTypeDraft(workType.id);setWorkTypeHistory(history=>[[new Date().toLocaleString(),`${workTypeCode(workType)} - ${workType.name}`,'Deleted',money(workType.rate),'-',workType.status],...history])}})};

  const startEditEntry=(entry:WorkEntry&{workType:WorkType;amount:number})=>{const paid=paidSlipForEntry(entry.employeeId,entry.date);if(paid){setWorkProtectedNotice({title:'Cannot Edit Paid Entry',message:`This work entry is already included in recorded salary slip ${paid.id} (${displayDate(paid.from)} to ${displayDate(paid.to)}). Delete that salary slip first if you need to edit it.`});return;}setCorrectionReason('');setWorkLinkMessage('');setEditEntry(entry);setEditForm({date:entry.date,workTypeId:entry.workTypeId,quantity:entry.quantity,remarks:entry.remarks})};

  const saveEditedEntry=()=>{

    if(!editEntry||!editForm||!editForm.workTypeId||editForm.quantity<=0)return;

    try {

      if(editEntry.jobId){

        if(!jobWork)throw Error('Job work is unavailable.');

        jobWork.correctWork(editEntry,{date:editForm.date,quantity:Number(editForm.quantity)},correctionReason);

      }else{

        const updated={...editEntry,...editForm,quantity:Number(editForm.quantity)};

        setWorkEntries(current=>current.map(w=>w.id===updated.id?updated:w));

      }

      setEditEntry(null);setEditForm(null);setWorkLinkMessage('');

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };

  const confirmDeleteEntry=()=>{

    if(!deleteEntry)return;

    try {

      if(deleteEntry.jobId){

        if(!jobWork)throw Error('Job work is unavailable.');

        jobWork.correctWork(deleteEntry,null,correctionReason);

      }else setWorkEntries(current=>current.filter(w=>w.id!==deleteEntry.id));

      setDeleteEntry(null);setWorkLinkMessage('');

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };

  const [importWorkModal,setImportWorkModal]=useState<{image:string;apiKeyInput:string;defaultUnit:string;duplicateAction:'skip'|'update';extracting:boolean;error:string;items:{key:string;selected:boolean;name:string;rate:number;unit:string;existing:WorkType|null}[]}|null>(null);

  const openImportWorkModal=()=>setImportWorkModal({image:'',apiKeyInput:getStoredGeminiApiKey(),defaultUnit:'piece',duplicateAction:'skip',extracting:false,error:'',items:[]});

  const handleImportWorkSave=()=>{
    if(!importWorkModal)return;
    const chosen=importWorkModal.items.filter(r=>r.selected&&r.name.trim()&&Number.isFinite(r.rate)&&r.rate>=0);
    if(!chosen.length){setImportWorkModal(m=>m?{...m,error:'Select at least one valid work type row.'}:m);return;}
    const byName=new Map(workTypes.map(w=>[w.name.trim().toLowerCase(),w]));
    const created:WorkType[]=[];
    const updatedMap=new Map<string,WorkType>();
    const historyRows:string[][]=[];
    for(const row of chosen){
      const key=row.name.trim().toLowerCase();
      const match=byName.get(key);
      if(match){
        if(importWorkModal.duplicateAction==='update'){
          const next={...match,rate:row.rate,unit:row.unit.trim()||match.unit};
          updatedMap.set(match.id,next);
          historyRows.push([new Date().toLocaleString(),`${workTypeCode(next)} - ${next.name}`,'Rate updated',money(match.rate),money(next.rate),next.status]);
        }
        continue;
      }
      const next:WorkType={id:nextEntryId([...workTypes,...created],'WT'),code:String(workTypes.length+created.length+1),name:row.name.trim(),rate:row.rate,unit:row.unit.trim()||importWorkModal.defaultUnit,status:'Active'};
      created.push(next);
      byName.set(key,next);
      historyRows.push([new Date().toLocaleString(),`${workTypeCode(next)} - ${next.name}`,'Created','-',money(next.rate),next.status]);
    }
    setWorkTypes(current=>[...created,...current.map(w=>updatedMap.get(w.id)||w)]);
    if(historyRows.length)setWorkTypeHistory(history=>[...historyRows,...history]);
    setImportWorkModal(null);
  };

  const addWorkType=()=>{
    if(newWorkTypes.some(row=>!row.name.trim()||!row.unit.trim()||!Number.isFinite(row.rate)||row.rate<0)){setWorkTypeAddError('Enter a work type name, unit and valid rate for every row.');return;}
    const created:WorkType[]=[];
    for(const row of newWorkTypes){created.push({id:nextEntryId([...workTypes,...created],'WT'),code:row.code.trim()||String(workTypes.length+created.length+1),name:row.name.trim(),rate:row.rate,unit:row.unit.trim(),status:row.status})}
    setWorkTypes(current=>[...current,...created]);
    setWorkTypeHistory(history=>[...created.map(row=>[new Date().toLocaleString(),`${workTypeCode(row)} - ${row.name}`,'Created','-',money(row.rate),row.status]),...history]);
    setNewWorkTypes([emptyWorkType()]);setWorkTypeAddError('');setShowAddWorkType(false);
  };

  const nextEntryId=(entries:ReadonlyArray<{id?:string}>,prefix:string)=>`${prefix}-${String(entries.reduce((max,entry)=>{const n=Number(String(entry.id||'').replace(/\D/g,''));return Number.isFinite(n)&&n>max?n:max},0)+1).padStart(3,'0')}`;

  const advanceUsed=(advance:AdvanceEntry)=>advanceUsedInSalary(advance,salaryHistory);

  const openAdvance=(entry?:AdvanceEntry,view=false)=>{setAdvanceAction(null);setAdvanceNotice('');setAdvanceEditId(entry?.id||null);setAdvanceForm(entry?{date:entry.date,employeeId:entry.employeeId,amount:entry.amount,mode:entry.mode,remarks:entry.remarks}:{date:new Date().toISOString().slice(0,10),employeeId,amount:0,mode:'Cash',remarks:''});setAdvanceModal(entry?(view?'view':'edit'):'add');};

  const deleteAdvance=(entry:AdvanceEntry)=>{setAdvanceAction(null);if(advanceUsed(entry)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be deleted.');return;}setConfirmAdvanceDelete(entry);};

  const addAdvance=()=>{if(!advanceForm.employeeId||!advanceForm.date||!Number.isFinite(advanceForm.amount)||advanceForm.amount<=0){setAdvanceNotice('Select an employee, date and advance amount greater than zero.');return;}const existing=advances.find(row=>row.id===advanceEditId);if(existing&&advanceUsed(existing)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be edited.');return;}setAdvances(current=>existing?current.map(row=>row.id===existing.id?{...row,...advanceForm,amount:Number(advanceForm.amount)}:row):[{id:nextEntryId(current,'ADV'),...advanceForm,amount:Number(advanceForm.amount)},...current]);setAdvanceModal(null);setAdvanceNotice(existing?'Advance updated.':'Advance added.');};



  const defaultOtRateFor=(empId:string)=>{
    const prev=overtimeEntries.find(ot=>ot.employeeId===empId&&ot.hourlyRate>0);
    if(prev)return prev.hourlyRate;
    const otWt=activeWorkTypes.find(w=>/^(ot|overtime)$/i.test(w.name.trim())||/^ot$/i.test((w.code||'').trim()));
    return otWt?.rate||0;
  };

  const addWorkEntry=()=>{
    for(let idx=0;idx<staffWorkCards.length;idx++){
      const card=staffWorkCards[idx];
      const label=staffWorkCards.length>1?`Staff #${idx+1}: `:'';
      if(!card.employeeId){setWorkLinkMessage(`${label}Select an employee before saving.`);return}
      const hasWorkRows=card.rows.some(row=>Boolean(row.workTypeId)||Number(row.quantity)>0);
      if(!hasWorkRows&&!card.otDraft){setWorkLinkMessage(`${label}Select a work type and quantity greater than zero for every row.`);return}
      if(hasWorkRows&&card.rows.some(row=>!row.workTypeId||!Number.isFinite(row.quantity)||row.quantity<=0)){setWorkLinkMessage(`${label}Select a work type and quantity greater than zero for every row.`);return}
      if(card.otDraft&&(!Number.isFinite(card.otDraft.hours)||card.otDraft.hours<=0||!Number.isFinite(card.otDraft.hourlyRate)||card.otDraft.hourlyRate<=0)){setWorkLinkMessage(`${label}Enter Overtime (OT) hours and hourly rate greater than zero.`);return}
      const paidSlip=paidSlipForEntry(card.employeeId,card.date);
      if(paidSlip){setWorkLinkMessage(`${label}Salary already recorded for ${paidSlip.from} to ${paidSlip.to}.`);return}
      if(hasWorkRows&&card.jobId){
        const job=jobWork?.jobs.find(j=>j.id===card.jobId);
        if(!jobWork||!job||!card.operationId||!activeStaff.some(row=>row.id===card.employeeId)){setWorkLinkMessage(`${label}Select a job operation, active employee and active salary work type.`);return}
        for(const row of card.rows){
          if(!activeWorkTypes.find(wt=>wt.id===row.workTypeId)){setWorkLinkMessage(`${label}Select an active salary work type.`);return}
        }
      }
    }

    try {
      if(linkedSave.current===staffWorkCards)return;
      const newGeneralEntries:WorkEntry[]=[];
      const newOtEntries:OvertimeEntry[]=[];
      const savedDetails:{workType:string;qty:number;rate:number;amount:number;remarks:string}[]=[];
      const savedStaffNames:string[]=[];
      const savedDates=new Set<string>();

      for(const card of staffWorkCards){
        const empName=activeStaff.find(row=>row.id===card.employeeId)?.name||employees.find(row=>row.id===card.employeeId)?.name||card.employeeId;
        savedStaffNames.push(empName);
        savedDates.add(card.date);
        const prefix=staffWorkCards.length>1?`${empName} · `:'';
        const hasWorkRows=card.rows.some(row=>Boolean(row.workTypeId)||Number(row.quantity)>0);

        if(hasWorkRows){
          if(card.jobId){
            for(const row of card.rows){
              const workType=activeWorkTypes.find(wt=>wt.id===row.workTypeId);
              if(!workType)throw Error('Select an active salary work type.');
              jobWork!.saveProgress(card.jobId,{id:crypto.randomUUID(),operationId:card.operationId,employeeName:empName,createdAt:new Date().toISOString(),date:card.date,employeeId:card.employeeId,quantity:Number(row.quantity),remarks:row.remarks,salary:{workTypeId:workType.id,name:workType.name,code:workType.code,rate:workType.rate,unit:workType.unit}});
            }
          }else{
            for(const row of card.rows){
              const wt=activeWorkTypes.find(x=>x.id===row.workTypeId);
              newGeneralEntries.push({id:'',date:card.date,employeeId:card.employeeId,workTypeId:row.workTypeId,quantity:Number(row.quantity),remarks:row.remarks,rateSnapshot:wt?.rate});
            }
          }
          for(const row of card.rows){
            const wt=activeWorkTypes.find(x=>x.id===row.workTypeId);
            const rate=wt?.rate||0;
            const qty=Number(row.quantity);
            savedDetails.push({workType:`${prefix}${wt?`${workTypeCode(wt)} - ${wt.name}`:row.workTypeId}`,qty,rate,amount:rate*qty,remarks:row.remarks||'-'});
          }
        }

        if(card.otDraft){
          const otAmount=Math.round(card.otDraft.hours*card.otDraft.hourlyRate*100)/100;
          const otRow:OvertimeEntry={
            id:`OT-${Date.now().toString().slice(-6)}-${Math.floor(100+Math.random()*900)}`,
            date:card.date,
            employeeId:card.employeeId,
            hours:card.otDraft.hours,
            hourlyRate:card.otDraft.hourlyRate,
            amount:otAmount,
            remarks:card.otDraft.remarks.trim(),
            createdAt:new Date().toISOString(),
          };
          newOtEntries.push(otRow);
          savedDetails.push({workType:`${prefix}Overtime (OT)`,qty:card.otDraft.hours,rate:card.otDraft.hourlyRate,amount:otAmount,remarks:otRow.remarks||'-'});
        }
      }

      if(newGeneralEntries.length){
        setWorkEntries(current=>{
          let next=[...current];
          for(const item of [...newGeneralEntries].reverse()){
            next=[{...item,id:nextEntryId(next,'DW')},...next];
          }
          return next;
        });
      }
      if(newOtEntries.length){
        setOvertimeEntries(current=>[...newOtEntries,...current]);
      }

      linkedSave.current=staffWorkCards;
      setEmployeeId(staffWorkCards[0].employeeId);
      setStaffWorkCards([{...emptyStaffWorkCard(staffWorkCards[0].date),employeeId:staffWorkCards[0].employeeId}]);
      setWorkLinkMessage('');
      const uniqueNames=Array.from(new Set(savedStaffNames));
      const uniqueDates=Array.from(savedDates);
      setWorkSavedPopup({
        date:uniqueDates.length===1?uniqueDates[0]:`${uniqueDates.length} Dates`,
        employeeName:uniqueNames.length===1?uniqueNames[0]:`${uniqueNames.length} Staff (${uniqueNames.join(', ')})`,
        rows:savedDetails,
      });

    }catch(error){setWorkLinkMessage((error as Error).message)}

  };



  const totalProduction=periodWork.reduce((a,w)=>a+w.quantity,0);

  const periodAttendance = useMemo(() => {

    return (attendance || []).filter(a => a.employeeId === employeeId && inRange(a.date, from, to));

  }, [attendance, employeeId, from, to]);

  const attendancePresentDays = periodAttendance.filter(a => a.status === 'Present').length;

  const attendanceHalfDays = periodAttendance.filter(a => a.status === 'Half Day').length * 0.5;

  const attendanceAbsentOnly = periodAttendance.filter(a => a.status === 'Absent').length + attendanceHalfDays;

  const attendanceLeaveOnly = periodAttendance.filter(a => a.status === 'Leave').length;

  const attendanceWorkedDays = attendancePresentDays + attendanceHalfDays;

  const autoWorkedDaysCount = attendanceWorkedDays > 0 ? attendanceWorkedDays : new Set(periodWork.map(w => w.date)).size;

  const workedDaysCount = salaryType === 'Daily Wage' && dailyWorkedDaysOverride !== null ? dailyWorkedDaysOverride : autoWorkedDaysCount;

  const pieceWorkTotal=summary.reduce((a,b)=>a+b.amount,0);

  const fixedMonthlySalary=selectedEmp?.monthlySalary||0;

  const dailyWageRate=selectedEmp?.dailyRate||0;

  

  const autoLeaveDeduction=Math.round(leaveDays*(fixedMonthlySalary/30));

  const leaveDeductionAmount=leaveDeductionMode==='Auto'?autoLeaveDeduction:leaveDeductionMode==='Manual'?manualDeduction:0;

  const periodOvertime=overtimeEntries.filter(ot=>ot.employeeId===employeeId&&inRange(ot.date,from,to));
  const otHoursTotal=Math.round(periodOvertime.reduce((s,ot)=>s+ot.hours,0)*100)/100;
  const otAmountTotal=Math.round(periodOvertime.reduce((s,ot)=>s+ot.amount,0)*100)/100;

  const grossBeforeDeduction=salaryType==='Fixed Monthly'?fixedMonthlySalary:salaryType==='Daily Wage'?(dailyWageRate*workedDaysCount):pieceWorkTotal;

  const totalWork=Math.max(0,grossBeforeDeduction-(salaryType==='Fixed Monthly'?leaveDeductionAmount:0))+otAmountTotal;



  const advancesBefore=advances.filter(a=>a.employeeId===employeeId&&a.date<from).reduce((a,b)=>a+b.amount,0);

  const priorRecoveries=salaryHistory.filter(s=>s.employeeId===employeeId&&s.to<from).reduce((a,b)=>a+b.recover,0);

  const openingAdvance=Math.max(0,advancesBefore-priorRecoveries);

  const advanceDuring=advances.filter(a=>a.employeeId===employeeId&&inRange(a.date,from,to)).reduce((a,b)=>a+b.amount,0);

  const periodRecoveries=salaryHistory.filter(s=>s.employeeId===employeeId&&s.to>=from&&(!to||s.to<=to)).reduce((a,b)=>a+(b.recover||0),0);

  const pendingAdvance=Math.max(0,openingAdvance+advanceDuring-periodRecoveries);

  const maxRecover=Math.min(totalWork,pendingAdvance);

  const safeRecover=Math.min(Math.max(0,recover),maxRecover);

  const netPayable=Math.round((totalWork-safeRecover+roundOffAdjustment)*100)/100;

  const closingAdvance=pendingAdvance-safeRecover;

  const ledger=[

    ...advances.filter(a=>a.employeeId===employeeId&&a.date<=to).map(a=>({date:a.date,type:'Advance Given',amount:a.amount,delta:a.amount})),

    ...salaryHistory.filter(s=>s.employeeId===employeeId&&s.to<=to).map(s=>({date:s.paidDate,type:'Advance Recovered',amount:s.recover,delta:-s.recover})),

    {date:to,type:'Current Salary Recovery',amount:safeRecover,delta:-safeRecover}

  ].sort((a,b)=>a.date.localeCompare(b.date));

  let ledgerBalance=0;

  const ledgerRows=ledger.map(l=>{ledgerBalance=Math.max(0,ledgerBalance+l.delta);return [l.date,l.type,money(l.amount),money(ledgerBalance)]});

  const reportEmployees=employeeId?[employee]:unitFilteredEmployees;

  const employeeSalaryRows=reportEmployees.map(e=>{
    const st=normalizeSalaryType(e.salaryType);
    const rows=workEntries.filter(w=>w.employeeId===e.id&&inRange(w.date,from,to));
    const pieceGross=rows.reduce((sum,w)=>{const wt=workTypes.find(x=>x.id===w.workTypeId)||defaultWorkTypes.find(x=>x.id===w.workTypeId)!;return sum+w.quantity*(w.rateSnapshot??wt?.rate??0)},0);
    const periodSlips=salaryHistory.filter(s=>s.employeeId===e.id&&(!to||s.from<=to)&&(!from||s.to>=from));
    const empAtt=(attendance||[]).filter(a=>a.employeeId===e.id&&inRange(a.date,from,to));
    const workedDays=empAtt.reduce((sum,a)=>sum+(a.status==='Present'?1:a.status==='Half Day'?0.5:0),0);
    const gross=periodSlips.length>0
      ? periodSlips.reduce((sum,p)=>sum+(p.gross||0),0)
      : st==='Fixed Monthly'
        ? (e.monthlySalary||0)
        : st==='Daily Wage'
          ? workedDays*(e.dailyRate||0)
          : pieceGross;
    const adv=advances.filter(a=>a.employeeId===e.id&&(!to||a.date<=to)).reduce((a,b)=>a+b.amount,0);
    const rec=employeeId?safeRecover:periodSlips.reduce((sum,p)=>sum+(p.recover||0),0);
    const net=employeeId?netPayable:Math.max(0,gross-rec);
    return {row:[e.name,money(gross),money(adv),money(rec),money(net)],hasData:gross>0||adv>0||rec>0||st==='Fixed Monthly'||st==='Daily Wage'};
  }).filter(item=>employeeId||item.hasData).map(item=>item.row);

  const allLedgerRows=(()=>{
    if(employeeId)return ledgerRows;
    const events=[
      ...advances.filter(a=>(!to||a.date<=to)&&matchesUnit(a.employeeId)&&matchesSalaryType(a.employeeId)).map(a=>({empId:a.employeeId,date:a.date,type:'Advance Given',amount:a.amount,delta:a.amount})),
      ...salaryHistory.filter(s=>(!to||s.paidDate<=to)&&matchesUnit(s.employeeId,s.unit)&&matchesSalaryType(s.employeeId)).map(s=>({empId:s.employeeId,date:s.paidDate,type:`Salary Recovery (${s.id})`,amount:s.recover||0,delta:-(s.recover||0)})),
    ].filter(ev=>ev.amount>0).sort((a,b)=>a.date.localeCompare(b.date));
    const balances:Record<string,number>={};
    return events.map(ev=>{
      balances[ev.empId]=Math.max(0,(balances[ev.empId]||0)+ev.delta);
      const name=employees.find(e=>e.id===ev.empId)?.name||ev.empId;
      return [ev.date,name,ev.type,money(ev.amount),money(balances[ev.empId])];
    });
  })();

  const reportWork=employeeId?periodWork:workEntries.filter(w=>matchesUnit(w.employeeId)&&matchesSalaryType(w.employeeId)&&inRange(w.date,from,to));
  const reportProduction=reportWork.reduce((sum,w)=>sum+w.quantity,0);

  const advanceBalanceRows=reportEmployees.map(e=>{
    const advGiven=advances.filter(a=>a.employeeId===e.id&&(!to||a.date<=to)).reduce((sum,a)=>sum+a.amount,0);
    const rec=employeeId?safeRecover:salaryHistory.filter(s=>s.employeeId===e.id&&(!to||s.from<=to)&&(!from||s.to>=from)).reduce((sum,p)=>sum+(p.recover||0),0);
    const pending=Math.max(0,advGiven-rec);
    return {row:[e.name,money(advGiven),money(rec),money(pending)],hasData:advGiven>0||rec>0};
  }).filter(item=>employeeId||item.hasData).map(item=>item.row);

  const wageReports=[

    {title:'Staff-wise salary report',copy:'Gross work, advances, recovery and net payable',headers:['STAFF','WORK AMOUNT','ADVANCE','RECOVERED','NET PAYABLE'],rows:employeeSalaryRows,paged:true},

    {title:'Employee ledger report',copy:'Advance given and recovered balance trail',headers:employeeId?['DATE','TYPE','AMOUNT','BALANCE ADVANCE']:['DATE','EMPLOYEE','TYPE','AMOUNT','BALANCE ADVANCE'],rows:allLedgerRows,paged:true},

    {title:'Work-type-wise production report',copy:`${reportProduction} pieces completed by ${employeeId?employee.name:'All Staff'} between selected dates`,headers:['WORK TYPE','TOTAL QTY','RATE','AMOUNT'],rows:workTypes.map(wt=>{const rows=reportWork.filter(w=>w.workTypeId===wt.id);const qty=rows.reduce((sum,w)=>sum+w.quantity,0);return [`${workTypeCode(wt)} - ${wt.name}`,String(qty),new Set(rows.map(w=>w.rateSnapshot??wt.rate)).size>1?'Mixed rates':money(rows[0]?.rateSnapshot??wt.rate),money(rows.reduce((total,w)=>total+w.quantity*(w.rateSnapshot??wt.rate),0))]}),paged:true},

    {title:'Advance balance report',copy:'Pending advance after selected salary recovery',headers:['EMPLOYEE','ADVANCE GIVEN','RECOVERED','PENDING'],rows:advanceBalanceRows,paged:!employeeId}

  ];

  const selectedPrintReport=printReportIndex===null?null:wageReports[printReportIndex];

  const workReportPageCount=Math.max(1,Math.ceil(workRows.length/workReportPageSize));

  const summaryPageCount=Math.max(1,Math.ceil(summary.length/summaryPageSize));

  const pagedWorkRows=workRows.slice((workReportPage-1)*workReportPageSize,workReportPage*workReportPageSize);

  const pagedSummary=summary.slice((summaryPage-1)*summaryPageSize,summaryPage*summaryPageSize);

  const breakdownPageCount=Math.max(1,Math.ceil(workRows.length/breakdownPageSize));

  const safeBreakdownPage=Math.min(breakdownPage,breakdownPageCount);

  const pagedBreakdownRows=workRows.slice((safeBreakdownPage-1)*breakdownPageSize,safeBreakdownPage*breakdownPageSize);

  const filteredWorkTypes=useMemo(()=>workTypes.filter(row=>(!workTypeStatus||row.status===workTypeStatus)&&(!workTypeSearch.trim()||`${row.name} ${workTypeCode(row)} ${row.unit}`.toLowerCase().includes(workTypeSearch.trim().toLowerCase()))),[workTypes,workTypeStatus,workTypeSearch]);
  const workTypePageCount=Math.max(1,Math.ceil(filteredWorkTypes.length/workTypePageSize));

  const safeWorkTypePage=Math.min(Math.max(1,workTypePage),workTypePageCount);

  const pagedWorkTypes=useMemo(()=>{

    const start=(safeWorkTypePage-1)*workTypePageSize;

    return filteredWorkTypes.slice(start,start+workTypePageSize);

  },[filteredWorkTypes,safeWorkTypePage,workTypePageSize]);

  useEffect(()=>{setWorkReportPage(1);setSummaryPage(1);setBreakdownPage(1)},[employeeId,from,to]);

  useEffect(()=>{setMenuPos(null);setViewEntry(null);setEditEntry(null);setEditForm(null);setDeleteEntry(null)},[employeeId,from,to]);

  useEffect(()=>{const close=()=>setMenuPos(null);window.addEventListener('click',close);return()=>window.removeEventListener('click',close)},[]);

  useEffect(()=>{setWorkReportPage(page=>Math.min(page,workReportPageCount));setSummaryPage(page=>Math.min(page,summaryPageCount));setBreakdownPage(page=>Math.min(page,breakdownPageCount));setWorkTypePage(p=>Math.min(Math.max(1,p),workTypePageCount))},[workReportPageCount,summaryPageCount,breakdownPageCount,workTypePageCount]);



  const filteredGarmentPrices = useMemo(() => {

    return garmentPrices.filter(p => {

      if(priceGender!=='All'&&(p.gender||'Common')!==priceGender)return false;

      if(priceSize!=='All'&&p.size!==priceSize)return false;

      if (garmentPriceFilterGarment !== 'All' && p.garmentType !== garmentPriceFilterGarment) return false;

      if (garmentPriceFilterQuality !== 'All' && p.quality !== garmentPriceFilterQuality) return false;

      if (garmentPriceSearch.trim()) {

        const q = garmentPriceSearch.trim().toLowerCase();

        const matches = p.garmentType.toLowerCase().includes(q) ||

          p.size.toLowerCase().includes(q) ||

          p.quality.toLowerCase().includes(q) ||

          String(p.price).includes(q) ||

          (p.remarks || '').toLowerCase().includes(q);

        if (!matches) return false;

      }

      return true;

    });

  }, [garmentPrices, garmentPriceFilterGarment, garmentPriceFilterQuality, garmentPriceSearch,priceGender,priceSize]);



  const garmentPricePageCount = Math.max(1, Math.ceil(filteredGarmentPrices.length / garmentPricePageSize));

  const safeGarmentPricePage = Math.min(Math.max(1, garmentPricePage), garmentPricePageCount);

  const pagedGarmentPrices = useMemo(() => {

    const start = (safeGarmentPricePage - 1) * garmentPricePageSize;

    return filteredGarmentPrices.slice(start, start + garmentPricePageSize);

  }, [filteredGarmentPrices, safeGarmentPricePage, garmentPricePageSize]);



  useEffect(() => {

    setGarmentPricePage(p => Math.min(Math.max(1, p), garmentPricePageCount));

  }, [garmentPricePageCount]);



  const handleAddGarmentPrice = () => {

    try{catalog.add(newGarmentPrice.garmentType);}catch(error){window.alert(error instanceof Error?error.message:'Unable to add garment');return;}

    if (!newGarmentPrice.garmentType.trim() || !newGarmentPrice.size.trim() || newGarmentPrice.price <= 0) {

      window.alert('Please enter Garment Type, Size, and a Price greater than 0.');

      return;

    }

    const id = `GP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const created: GarmentPrice = {

      id,gender:newGarmentPrice.gender||'Common',status:'Active',

      quality: newGarmentPrice.quality.trim() || 'Standard',

      garmentType: newGarmentPrice.garmentType.trim(),

      size: newGarmentPrice.size.trim(),

      price: Number(newGarmentPrice.price),

      remarks: newGarmentPrice.remarks?.trim() || ''

    };

    setGarmentPrices(current => [created, ...current]);

    setNewGarmentPrice(prev => ({ ...prev, price: 0, remarks: '' }));

    setGarmentPriceSuccess(`Added price for ${created.garmentType} (Size ${created.size}) — ${money(created.price)}.`);

    setTimeout(() => setGarmentPriceSuccess(''), 3500);

  };



  const handleSaveEditGarmentPrice = () => {

    if (!editGarmentPriceDraft || !editGarmentPriceDraft.garmentType.trim() || !editGarmentPriceDraft.size.trim() || editGarmentPriceDraft.price <= 0) {

      window.alert('Please enter Garment Type, Size, and a Price greater than 0.');

      return;

    }

    setGarmentPrices(current => current.map(p => p.id === editGarmentPriceDraft.id ? {

      ...editGarmentPriceDraft,

      quality: editGarmentPriceDraft.quality.trim() || 'Standard',

      garmentType: editGarmentPriceDraft.garmentType.trim(),

      size: editGarmentPriceDraft.size.trim(),

      price: Number(editGarmentPriceDraft.price),

      remarks: editGarmentPriceDraft.remarks?.trim() || ''

    } : p));

    setEditingPriceId(null);

    setEditGarmentPriceDraft(null);

    setGarmentPriceSuccess('Garment price updated successfully.');

    setTimeout(() => setGarmentPriceSuccess(''), 3500);

  };



  const handleDeleteGarmentPrice = (item: GarmentPrice) => {
    setMasterConfirm({
      title: 'Delete Garment Price?',
      message: `Delete price for ${item.garmentType} (Size ${item.size}, ${item.quality}) — ${money(item.price)}?`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => {
        setGarmentPrices(current => current.filter(p => p.id !== item.id));
        if (editingPriceId === item.id) {
          setEditingPriceId(null);
          setEditGarmentPriceDraft(null);
        }
        setGarmentPriceSuccess(`Deleted price entry for ${item.garmentType} (Size ${item.size}).`);
        setTimeout(() => setGarmentPriceSuccess(''), 3500);
      },
    });
  };

  const renderWorkTypeRow=(w:WorkType)=>{const draft=workTypeDrafts[w.id]||w;const changed=!!workTypeDrafts[w.id];return <div key={w.id} className={changed?'master-row draft-master-row':'master-row'}><input value={draft.name} onChange={e=>updateWorkTypeDraft(w,{name:e.target.value})}/><input value={workTypeCode(draft)} onChange={e=>updateWorkTypeDraft(w,{code:e.target.value})}/><input type="number" min="0" value={draft.rate} onChange={e=>updateWorkTypeDraft(w,{rate:Number(e.target.value)})}/><input value={draft.unit} onChange={e=>updateWorkTypeDraft(w,{unit:e.target.value})}/><select value={draft.status} onChange={e=>updateWorkTypeDraft(w,{status:e.target.value as 'Active'|'Inactive'})}><option>Active</option><option>Inactive</option></select><div className="row-actions"><button className="save-btn" disabled={!changed} onClick={()=>saveWorkType(w.id)}><Save size={14}/> Save</button>{changed&&<button className="outline mini-action" onClick={()=>clearWorkTypeDraft(w.id)}>Cancel</button>}<button className="danger-btn" onClick={()=>deleteWorkType(w)}>Delete</button></div></div>};

  const renderWorkEntryRow=(w:WorkEntry&{workType:WorkType;amount:number})=>{const open=menuPos?.key===w.id;const rowEmpName=employees.find(e=>e.id===w.employeeId)?.name||w.employeeId;return <tr key={w.id}><td>{w.date}</td><td><strong>{rowEmpName}</strong></td><td><strong>{workTypeCode(w.workType)} - {w.workType.name}</strong></td><td>{w.quantity}</td><td>{money(w.workType.rate)}</td><td><strong>{money(w.amount)}</strong></td><td>{w.remarks||'-'}</td><td><div className="action-menu"><button className="action-menu-btn" title="Actions" onClick={e=>{e.stopPropagation();if(open){setMenuPos(null)}else{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();setMenuPos({key:w.id,x:Math.min(r.right-132,window.innerWidth-150),y:r.bottom+5})}}}>⋯</button>{open&&<div className="action-menu-drop" style={{left:menuPos.x,top:menuPos.y}} onClick={e=>e.stopPropagation()}><button onClick={()=>{setViewEntry(w);setMenuPos(null)}}><Eye size={14}/> View</button><button onClick={()=>{startEditEntry(w);setMenuPos(null)}}><Pencil size={14}/> Edit</button><button className="danger" onClick={()=>{setMenuPos(null);const paid=paidSlipForEntry(w.employeeId,w.date);if(paid){setWorkProtectedNotice({title:'Cannot Delete Paid Entry',message:`This work entry is already included in recorded salary slip ${paid.id} (${displayDate(paid.from)} to ${displayDate(paid.to)}). Delete that salary slip first if you need to delete it.`});return;}setCorrectionReason('');setWorkLinkMessage('');setDeleteEntry(w);}}><Trash2 size={14}/> Delete</button></div>}</div></td></tr>};

  const nextSalId=`SAL-${String(salaryHistory.length+1).padStart(3,'0')}`;

  

  const slipDoc=(p:SalaryPayment,no=p.id)=>{

    const emp=employees.find(e=>e.id===p.employeeId)||selectedEmp||{id:'',name:'-',type:'-',mobile:'-',address:'',joiningDate:'',status:'Active' as const,dailyRate:0,monthlySalary:0};

    const daysWorked=p.workedDays??(p.id==='CURRENT'?workedDaysCount:0);

    const st=p.salaryType||(p.id==='CURRENT'?salaryType:'Piece Rate');

    const salaryTypeLabel=st==='Fixed Monthly'?'Fixed Monthly':st==='Daily Wage'?'Daily Wage':'Piece Rate';

    const lDays=p.leaveDays??(p.id==='CURRENT'?leaveDays:0);

    const lDeduct=p.leaveDeductionAmount??(p.id==='CURRENT'?leaveDeductionAmount:0);



    const slipUnit=multiUnit?(p.unit||emp.unit):undefined;
    const slipCompany=slipUnit?{...company,name:slipUnit}:company;

    return <div className="tax-doc salary-doc" style={{border:'1.5px solid #1d4ed8',borderRadius:10,padding:'14px 18px',background:'#fff',fontSize:'12.5px'}}>
      <SalaryPrintHeader company={slipCompany}/>
      <h1 style={{color:'#1e3a8a',fontSize:'13px',letterSpacing:'0.5px',margin:'6px 0 8px',textAlign:'center',textTransform:'uppercase'}}>SALARY SLIP &amp; PAYMENT STATEMENT — {displayDate(p.from)} to {displayDate(p.to)}</h1>
      <div className="doc-parties" style={{marginBottom:6}}>
        <div style={{padding:'6px 12px',minHeight:0}}>
          <p style={{margin:'2px 0'}}><strong>Staff:</strong> {emp.name}</p>
          <p style={{margin:'2px 0'}}><strong>Employee ID:</strong> {p.employeeId}</p>
          <p style={{margin:'2px 0'}}><strong>Role:</strong> {emp.type || 'Staff'}</p>
          <p style={{margin:'2px 0'}}><strong>Salary Structure:</strong> {salaryTypeLabel}</p>
          {multiUnit&&(p.unit||emp.unit)&&<p style={{margin:'2px 0'}}><strong>Garment Unit:</strong> {p.unit||emp.unit}</p>}
        </div>
        <div style={{padding:'6px 12px',minHeight:0}}>
          <p style={{margin:'2px 0'}}><strong>Slip No:</strong> {no}</p>
          <p style={{margin:'2px 0'}}><strong>Work Summary:</strong> {daysWorked} Days · {p.pieces} pcs{(p.otHours||0)>0?` · ${p.otHours} OT hrs`:''}</p>
          <p style={{margin:'2px 0'}}><strong>Payment Mode:</strong> {p.mode}</p>
        </div>
      </div>
      <div style={{display:'flex',flexWrap:'wrap',gap:'6px 16px',padding:'6px 10px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:6,fontSize:'11.5px',marginBottom:8}}>
        <span><strong>Opening Advance:</strong> {money(p.openingAdvance)}</span>
        <span><strong>Advance During Period:</strong> {money(p.advanceDuring)}</span>
        <span><strong>Pending Before Recovery:</strong> {money(p.pendingAdvance)}</span>
        <span><strong>Closing Advance:</strong> {money(p.closingAdvance)}</span>
      </div>
      <table className="doc-table" style={{marginBottom:8}}>
        <thead><tr><th>EARNINGS &amp; DEDUCTIONS</th><th>CALCULATION DETAIL</th><th style={{textAlign:'right'}}>AMOUNT</th></tr></thead>
        <tbody>
          <tr><td style={{padding:'5px 8px'}}>{salaryTypeLabel} ({displayDate(p.from)} to {displayDate(p.to)})</td><td style={{padding:'5px 8px'}}>{st==='Fixed Monthly'?`Base Monthly Pay (${money(emp.monthlySalary||fixedMonthlySalary)})`:st==='Daily Wage'?`Daily Rate (${money(emp.dailyRate||dailyWageRate)}/day × ${daysWorked} Days)`:`${daysWorked} Days • ${p.pieces} pcs`}</td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(st==='Fixed Monthly'?(emp.monthlySalary||fixedMonthlySalary):Math.max(0,p.gross-(p.otAmount||0)))}</td></tr>
          {(p.otAmount||0)>0&&<tr><td style={{padding:'5px 8px'}}>Overtime (OT)</td><td style={{padding:'5px 8px'}}>{p.otHours||0} hrs</td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(p.otAmount||0)}</td></tr>}
          {st==='Fixed Monthly'&&lDeduct>0&&<tr><td style={{padding:'5px 8px'}}>Leave Deduction</td><td style={{padding:'5px 8px'}}>{lDays} Days absent ({p.leaveDeductionMode==='Auto'?`Auto: ${money(emp.monthlySalary||fixedMonthlySalary)}/30 per day`:'Manual deduction'})</td><td style={{padding:'5px 8px',textAlign:'right'}}>- {money(lDeduct)}</td></tr>}
          <tr><td style={{padding:'5px 8px'}}>Advance Recovered</td><td style={{padding:'5px 8px'}}>Deducted from pending advance</td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(p.recover)}</td></tr>
          <tr><td style={{padding:'5px 8px'}}>Round Off Adjustment</td><td style={{padding:'5px 8px'}}>Manual round off</td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(p.roundOffAdjustment??0)}</td></tr>
          <tr className="salary-breakup-total" style={{background:'#eff6ff'}}><td colSpan={2} style={{padding:'6px 8px'}}><strong>Net Salary Paid — PAID</strong></td><td style={{padding:'6px 8px',textAlign:'right'}}><strong>{money(p.netPayable)}</strong></td></tr>
        </tbody>
      </table>
      <table className="doc-table" style={{marginBottom:10}}>
        <thead><tr style={{background:'#1d4ed8',color:'#fff'}}><th>Date</th><th>Slip No</th><th>Mode</th><th>Remarks</th><th style={{textAlign:'right'}}>Recovered</th><th style={{textAlign:'right'}}>Net Paid</th><th style={{textAlign:'right'}}>Closing Advance</th></tr></thead>
        <tbody>
          <tr><td style={{padding:'5px 8px'}}>{displayDate(p.paidDate)}</td><td style={{padding:'5px 8px'}}>{no}</td><td style={{padding:'5px 8px'}}>{p.mode}</td><td style={{padding:'5px 8px'}}>{p.remarks||'-'}</td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(p.recover)}</td><td style={{padding:'5px 8px',textAlign:'right'}}><strong>{money(p.netPayable)}</strong></td><td style={{padding:'5px 8px',textAlign:'right'}}>{money(p.closingAdvance)}</td></tr>
        </tbody>
      </table>
      <div className="doc-footer salary-footer" style={{marginTop:14}}><div><h3>Employee Signature</h3></div><div><h3>Authorised Signatory</h3><span>{company.name||'Garment Production ERP'}</span></div></div>
      <SalaryPrintFooter/>
    </div>;

  };

  

  const salaryPreviewPayment=salaryHistory.find(payment=>payment.employeeId===employeeId&&payment.from===from&&payment.to===to&&payment.netPayable===netPayable&&payment.recover===safeRecover);

  const salaryDoc=slipDoc({id:'CURRENT',paidDate:new Date().toISOString().slice(0,10),employeeId,from,to,recover:safeRecover,mode,remarks:'',gross:totalWork,otHours:otHoursTotal||undefined,otAmount:otAmountTotal||undefined,unit:selectedEmp?.unit,openingAdvance,advanceDuring,pendingAdvance,roundOffAdjustment,netPayable,closingAdvance,pieces:totalProduction,workedDays:workedDaysCount,salaryType,leaveDays,leaveDeductionMode,leaveDeductionAmount},nextSalId);

  // Build daily production breakdown: for each attendance-present day, sum workRows for that day + per-work-type breakdown

  const dailyProductionBreakdown = useMemo(() => {

    // Get all unique dates from attendance (Present or Half Day) sorted

    const attendanceDays = periodAttendance

      .filter(a => a.status === 'Present' || a.status === 'Half Day')

      .map(a => a.date)

      .sort();

    // If no attendance entries, fall back to unique dates from work entries

    const workDates = [...new Set(workRows.map(w => w.date))].sort();

    const days = attendanceDays.length > 0 ? attendanceDays : workDates;

    return days.map(date => {

      const dayRows = workRows.filter(w => w.date === date);

      const dayQty = dayRows.reduce((a, b) => a + b.quantity, 0);

      const dayAmount = dayRows.reduce((a, b) => a + b.amount, 0);

      // Format DD-MM-YYYY

      const parts = date.split('-');

      const displayDate = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : date;

      // Per-work-type breakdown labels: "103-20 pcs, 101-60 pcs"

      const typeBreakdown = dayRows.map(w => `${workTypeCode(w.workType)}-${w.quantity} pcs`);

      return { date, displayDate, qty: dayQty, amount: dayAmount, typeBreakdown };

    }).filter(day => day.qty > 0);

  }, [periodAttendance, workRows]);



  const buildWorkBreakdownDoc = (p?: SalaryPayment) => {
    const targetEmp = p ? (employees.find(e => e.id === p.employeeId) || { id: p.employeeId, name: p.employeeId, type: 'Staff', mobile: '-', salaryType: p.salaryType || 'Piece Rate', dailyRate: 0, monthlySalary: 0, unit: p.unit }) : employee;
    const bdFrom = p ? p.from : from;
    const bdTo = p ? p.to : to;
    const bdSlipNo = p ? p.id : nextSalId;
    const bdSt = p ? (p.salaryType || normalizeSalaryType(targetEmp.salaryType)) : salaryType;
    const bdDailyRate = targetEmp.dailyRate || 0;
    const bdMonthlySalary = targetEmp.monthlySalary || 0;
    const bdLeaveDeduct = p ? (p.leaveDeductionAmount || 0) : leaveDeductionAmount;
    const bdUnit = multiUnit ? (p?.unit || targetEmp.unit) : undefined;
    const bdCompany = bdUnit ? { ...company, name: bdUnit } : company;

    const bdWorkEntries = p
      ? workEntries.filter(w => w.employeeId === p.employeeId && inRange(w.date, bdFrom, bdTo))
      : periodWork;
    const bdSummary = p
      ? Object.values(
          bdWorkEntries.reduce((acc, w) => {
            const wt = workTypes.find(x => x.id === w.workTypeId) || defaultWorkTypes.find(x => x.id === w.workTypeId);
            const name = wt ? `${workTypeCode(wt)} - ${wt.name}` : w.workTypeId;
            const rate = w.rateSnapshot ?? wt?.rate ?? 0;
            const cur = acc[name] || { name, qty: 0, amount: 0 };
            cur.qty += w.quantity;
            cur.amount += w.quantity * rate;
            acc[name] = cur;
            return acc;
          }, {} as Record<string, { name: string; qty: number; amount: number }>),
        )
      : summary;
    const bdOtEntries = p
      ? overtimeEntries.filter(ot => ot.employeeId === p.employeeId && inRange(ot.date, bdFrom, bdTo))
      : [];
    const bdOtHours = p ? (p.otHours ?? bdOtEntries.reduce((s, o) => s + o.hours, 0)) : otHoursTotal;
    const bdOtAmount = p ? (p.otAmount ?? bdOtEntries.reduce((s, o) => s + o.amount, 0)) : otAmountTotal;
    const bdProduction = p ? p.pieces : totalProduction;
    const bdTotalWork = p ? p.gross : totalWork;
    const bdRecover = p ? p.recover : safeRecover;
    const bdRoundOff = p ? (p.roundOffAdjustment ?? 0) : roundOffAdjustment;
    const bdNetPayable = p ? p.netPayable : netPayable;
    const bdClosingAdv = p ? p.closingAdvance : closingAdvance;

    const bdAttDays = p
      ? (attendance || []).filter(a => a.employeeId === p.employeeId && inRange(a.date, bdFrom, bdTo) && (a.status === 'Present' || a.status === 'Half Day')).map(a => a.date).sort()
      : [];
    const bdWorkDates = [...new Set(bdWorkEntries.map(w => w.date))].sort();
    const bdDaysList = p ? (bdAttDays.length > 0 ? bdAttDays : bdWorkDates) : [];
    const bdDailyBreakdown = p
      ? bdDaysList.map(d => {
          const dayRows = bdWorkEntries.filter(w => w.date === d);
          const dayQty = dayRows.reduce((a, b) => a + b.quantity, 0);
          const dayAmount = dayRows.reduce((a, b) => {
            const wt = workTypes.find(x => x.id === b.workTypeId) || defaultWorkTypes.find(x => x.id === b.workTypeId);
            return a + b.quantity * (b.rateSnapshot ?? wt?.rate ?? 0);
          }, 0);
          const parts = d.split('-');
          const dLabel = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : d;
          const typeBreakdown = dayRows.map(w => {
            const wt = workTypes.find(x => x.id === w.workTypeId) || defaultWorkTypes.find(x => x.id === w.workTypeId);
            return `${wt ? workTypeCode(wt) : w.workTypeId}-${w.quantity} pcs`;
          });
          return { date: d, displayDate: dLabel, qty: dayQty, amount: dayAmount, typeBreakdown };
        }).filter(day => day.qty > 0)
      : dailyProductionBreakdown;
    const bdWorkedDays = p ? (p.workedDays ?? bdDailyBreakdown.length) : workedDaysCount;

    return (
      <div className="tax-doc salary-doc">
        <SalaryPrintHeader company={bdCompany}/>
        <h1 style={{textAlign:'center',fontSize:'1.1em',fontWeight:800,letterSpacing:1,margin:'8px 0 12px',textTransform:'uppercase'}}>WORK BREAKDOWN &amp; SALARY SLIP</h1>
        <table style={{width:'100%',borderCollapse:'collapse',marginBottom:10,border:'1.5px solid #222'}}>
          <tbody>
            <tr>
              <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'20%'}}>
                <div style={{fontSize:11,color:'#555',fontWeight:600}}>Slip No</div>
                <div style={{fontWeight:700,fontSize:13}}>{bdSlipNo}</div>
              </td>
              <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'35%'}}>
                <div style={{fontSize:11,color:'#555',fontWeight:600}}>Pay Period</div>
                <div style={{fontWeight:700,fontSize:13}}>{displayDate(bdFrom)} to {displayDate(bdTo)}</div>
              </td>
              <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'22%'}}>
                <div style={{fontSize:11,color:'#555',fontWeight:600}}>Worked Days</div>
                <div style={{fontWeight:700,fontSize:13}}>{bdWorkedDays} Days</div>
              </td>
              <td style={{border:'1px solid #bbb',padding:'7px 12px',width:'23%'}}>
                <div style={{fontSize:11,color:'#555',fontWeight:600}}>Total Pieces</div>
                <div style={{fontWeight:700,fontSize:13}}>{bdProduction} pcs</div>
              </td>
            </tr>
          </tbody>
        </table>
        <table style={{width:'100%',borderCollapse:'collapse',marginBottom:10,border:'1.5px solid #222'}}>
          <thead>
            <tr>
              <th style={{border:'1px solid #1d4ed8',padding:'6px 12px',background:'#1d4ed8',color:'#ffffff',textAlign:'left',fontSize:12,fontWeight:700,width:'50%'}}>EMPLOYEE DETAILS</th>
              <th style={{border:'1px solid #1d4ed8',padding:'6px 12px',background:'#1d4ed8',color:'#ffffff',textAlign:'left',fontSize:12,fontWeight:700,width:'50%'}}>PAYMENT SUMMARY</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{border:'1px solid #bbb',padding:'10px 12px',verticalAlign:'top',fontSize:13}}>
                <div style={{fontWeight:700,marginBottom:4}}>{targetEmp.name}</div>
                <div>Employee ID: {targetEmp.id}</div>
                <div>Category / Role: {targetEmp.type}</div>
                <div>Salary Type: {bdSt}{bdSt==='Daily Wage'?` (${money(bdDailyRate)}/day)`:bdSt==='Fixed Monthly'?` (${money(bdMonthlySalary)}/month)`:''}</div>
                <div>Mobile: {targetEmp.mobile||'-'}</div>
              </td>
              <td style={{border:'1px solid #bbb',padding:'10px 12px',verticalAlign:'top',fontSize:13}}>
                <div>Gross work earnings: <strong style={{color:'#1e3a8a'}}>{money(bdTotalWork)}</strong></div>
                <div>Advance recovered: <strong>{money(bdRecover)}</strong></div>
                <div>Round Off: <strong>{money(bdRoundOff)}</strong></div>
                <div>Net payable: <strong style={{color:'#15803d',fontSize:14}}>{money(bdNetPayable)}</strong></div>
                <div>Closing advance balance: <strong>{money(bdClosingAdv)}</strong></div>
              </td>
            </tr>
          </tbody>
        </table>
        <table style={{width:'100%',borderCollapse:'collapse',marginBottom:0,border:'1.5px solid #222'}}>
          <thead>
            <tr>
              <th style={{border:'1px solid #1d4ed8',padding:'7px 10px',background:'#1d4ed8',color:'#ffffff',textAlign:'center',width:'8%',fontSize:12}}>SL</th>
              <th style={{border:'1px solid #1d4ed8',padding:'7px 12px',background:'#1d4ed8',color:'#ffffff',textAlign:'left',fontSize:12}}>WORK OPERATION / STITCH TYPE</th>
              <th style={{border:'1px solid #1d4ed8',padding:'7px 12px',background:'#1d4ed8',color:'#ffffff',textAlign:'center',width:'18%',fontSize:12}}>QTY (PCS)</th>
              <th style={{border:'1px solid #1d4ed8',padding:'7px 12px',background:'#1d4ed8',color:'#ffffff',textAlign:'right',width:'18%',fontSize:12}}>AMOUNT</th>
            </tr>
          </thead>
          <tbody>
            {bdSt==='Daily Wage'&&(
              <tr>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 10px',textAlign:'center',fontSize:13}}>1</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',fontWeight:600,fontSize:13}}>Daily Wage ({money(bdDailyRate)} / day × {bdWorkedDays} {bdWorkedDays===1?'day':'days'})</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'center',fontSize:13}}>{bdWorkedDays} {bdWorkedDays===1?'day':'days'} × {money(bdDailyRate)}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'right',fontSize:13}}>{money(bdDailyRate*bdWorkedDays)}</td>
              </tr>
            )}
            {bdSt==='Fixed Monthly'&&(
              <tr>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 10px',textAlign:'center',fontSize:13}}>1</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',fontWeight:600,fontSize:13}}>Fixed Monthly Salary{bdLeaveDeduct>0?` (less ${money(bdLeaveDeduct)} leave deduction)`:''}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'center',fontSize:13}}>{bdWorkedDays} {bdWorkedDays===1?'day':'days'}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'right',fontSize:13}}>{money(Math.max(0,bdMonthlySalary-bdLeaveDeduct))}</td>
              </tr>
            )}
            {bdSummary.map((row, i) => (
              <tr key={i}>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 10px',textAlign:'center',fontSize:13}}>{i + 1 + (bdSt==='Piece Rate'?0:1)}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',fontWeight:600,fontSize:13}}>{row.name}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'center',fontSize:13}}>{row.qty} pcs</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'right',fontSize:13}}>{money(row.amount)}</td>
              </tr>
            ))}
            {bdOtAmount > 0 && (
              <tr>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 10px',textAlign:'center',fontSize:13}}>{bdSummary.length + 1 + (bdSt==='Piece Rate'?0:1)}</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',fontWeight:600,fontSize:13}}>Overtime (OT)</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'center',fontSize:13}}>{bdOtHours} hrs</td>
                <td style={{border:'1px solid #e2e8f0',padding:'7px 12px',textAlign:'right',fontSize:13}}>{money(bdOtAmount)}</td>
              </tr>
            )}
            {!bdSummary.length && !bdOtAmount && bdSt==='Piece Rate' && (
              <tr><td colSpan={4} style={{border:'1px solid #e2e8f0',padding:'12px',textAlign:'center',color:'#64748b'}}>No work entries found for this period.</td></tr>
            )}
            <tr style={{background:'#f0fdf4'}}>
              <td colSpan={2} style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'right',fontWeight:700,fontSize:13}}>Total Work Operations:</td>
              <td style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'center',fontWeight:700,fontSize:13}}>{bdSt==='Daily Wage'?`${bdWorkedDays} days × ${money(bdDailyRate)}`:bdSt==='Fixed Monthly'?`${bdWorkedDays} days`:`${bdProduction} pcs`}{bdOtHours > 0 ? ` + ${bdOtHours} OT hrs` : ''}</td>
              <td style={{border:'1px solid #bbb',padding:'8px 12px',textAlign:'right',fontWeight:700,fontSize:13,color:'#15803d'}}>{money(bdTotalWork)}</td>
            </tr>
          </tbody>
        </table>
        {bdDailyBreakdown.length > 0 && (
          <div className="salary-daily-activity">
            <div className="salary-daily-title">Daily Work Activity ({bdWorkedDays} {bdWorkedDays === 1 ? 'Day' : 'Days'} Worked):</div>
            <div className="salary-daily-grid">
              {bdDailyBreakdown.map(day => (
                <div key={day.date} className="salary-daily-card">
                  <div className="salary-daily-heading">
                    <strong>{day.displayDate}</strong>
                    <strong className="salary-daily-amount">{money(day.amount)}</strong>
                  </div>
                  <div className="salary-daily-qty">{day.qty} pcs</div>
                  {day.typeBreakdown.length > 0 && (
                    <div className="salary-daily-details">
                      {day.typeBreakdown.map((entry, index) => <span key={index}>{entry}</span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <table style={{width:'100%',borderCollapse:'collapse',marginTop:10,border:'1.5px solid #222'}}>
          <tbody>
            <tr>
              <td style={{border:'1px solid #bbb',padding:'10px 16px',width:'50%'}}>
                <div style={{fontSize:12,color:'#555'}}>Total gross work amount</div>
                <div style={{fontWeight:800,fontSize:16,marginTop:4}}>{money(bdTotalWork)}</div>
              </td>
              <td style={{border:'1px solid #bbb',padding:'10px 16px',width:'50%'}}>
                <div style={{fontSize:12,color:'#555'}}>Net salary payable</div>
                <div style={{fontWeight:800,fontSize:16,marginTop:4,color:'#15803d'}}>{money(bdNetPayable)}</div>
              </td>
            </tr>
          </tbody>
        </table>
        <div className="doc-footer salary-footer" style={{marginTop:10}}>
          <div><h3>Authorised Signatory</h3><span>{bdCompany.name||'Garment Production ERP'}</span></div>
          <div><h3>Employee Signature</h3></div>
        </div>
        <SalaryPrintFooter/>
      </div>
    );
  };
  const workBreakdownDoc = buildWorkBreakdownDoc();

  const filteredSalaryHistory = useMemo(() => {

    return salaryHistory.filter(s => {
      if (employeeId && s.employeeId !== employeeId) return false;
      if (!matchesUnit(s.employeeId, s.unit)) return false;
      if (salaryTypeFilter !== 'All') {
        const slipSalaryType = s.salaryType ? normalizeSalaryType(s.salaryType) : normalizeSalaryType(employees.find(e => e.id === s.employeeId)?.salaryType);
        if (slipSalaryType !== salaryTypeFilter) return false;
      }
      return typeof s.gross === 'number';
    });

  }, [salaryHistory, employeeId, multiUnit, garmentUnitFilter, salaryTypeFilter, employees]);



  const salaryHistoryRows = useMemo(() => {

    return filteredSalaryHistory.map(s => {

      const emp = employees.find(e => e.id === s.employeeId);

      const empName = emp ? emp.name : (s.employeeId || '-');

      return [

        s.id,

        empName,

        s.paidDate,

        `${s.from} to ${s.to}`,

        s.salaryType || 'Piece Rate',

        s.workedDays ? `${s.workedDays} Days` : '-',

        `${s.pieces} pcs`,

        money(s.gross),

        money(s.recover),

        money(s.netPayable),

        s.mode

      ];

    });

  }, [filteredSalaryHistory, employees]);

  

  const recordSalary=()=>{
    const record:SalaryPayment={
      id:nextSalId,
      paidDate:payModalOpen&&payModalDate?payModalDate:new Date().toISOString().slice(0,10),
      employeeId,
      from,
      to,
      recover:safeRecover,
      mode,
      remarks:payModalOpen&&payModalRemarks.trim()?payModalRemarks.trim():(leaveDeductionAmount>0?`Salary ${from} to ${to} paid (Fixed Monthly - ${money(leaveDeductionAmount)} leave deduction)`:`Salary ${from} to ${to} paid (${salaryType})`),
      gross:totalWork,
      otHours:otHoursTotal||undefined,
      otAmount:otAmountTotal||undefined,
      unit:selectedEmp?.unit,
      openingAdvance,
      advanceDuring,
      pendingAdvance,
      roundOffAdjustment,
      netPayable,
      closingAdvance,
      pieces:totalProduction,
      workedDays:workedDaysCount,
      salaryType,
      leaveDays,
      leaveDeductionMode,
      leaveDeductionAmount,
      ...(payProof?{proofFile:payProof.dataUrl,proofFileName:payProof.name}:{})
    };
    const openSmsAfter=payModalOpen&&payModalSms;
    setSalaryHistory(current=>[record,...current]);
    setLastGeneratedSalary(record);
    payModalSnapshotRef.current=null;
    setPayModalOpen(false);
    setPayModalRemarks('');
    setPayProof(null);
    setPayProofError('');
    setSalarySaved(true);
    window.setTimeout(()=>setSalarySaved(false),4000);
    if(openSmsAfter)setViewHistory(record);
  };



  const paySalary=()=>{if(payLock.current)return;payLock.current=true;window.setTimeout(()=>{payLock.current=false},800);if(totalWork<=0&&safeRecover<=0&&roundOffAdjustment<=0)return;if(salaryHistory.some(s=>s.employeeId===employeeId&&s.from<=to&&s.to>=from)){setConfirmRecordAgain(true);return}recordSalary()};

  const confirmMasterDelete=async()=>{
    if(!deleteTarget)return;
    setMasterBusy(true);setMasterError('');
    try{
      let updated:SalaryPayment[];
      try{
        updated=await deleteSalaryPayment(deleteTarget.id,masterAuth.username,masterAuth.password);
      }catch(err){
        const msg=err instanceof Error?err.message:'';
        if(/not found/i.test(msg)){
          await verifyMaster(masterAuth.username,masterAuth.password);
          updated=salaryHistory.filter(s=>s.id!==deleteTarget.id);
        }else{
          throw err;
        }
      }
      setSalaryHistory(updated);
      setDeleteTarget(null);
      setMasterAuth({username:'',password:''});
      setSalaryDeleted(deleteTarget.id);
    }catch(error){
      setMasterError(error instanceof Error?error.message:'Delete failed — only master can delete salary slips');
    }finally{
      setMasterBusy(false);
    }
  };

  const editWorkType=editForm?workTypes.find(wt=>wt.id===editForm.workTypeId)||editEntry?.workType:null;

  const editAmount=editForm&&editWorkType?Number(editForm.quantity||0)*(editEntry?.rateSnapshot??editWorkType.rate):0;

  return <section className="content wage-workspace">

    {!mastersOnly&&<div className="segmented-pill-tabs wage-main-tabs">

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='work'?'active':''}`}

        onClick={()=>setWageTab('work')}

      >

        <ClipboardList size={16}/>

        <span>WORK ENTRY</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='advance'?'active':''}`}

        onClick={()=>setWageTab('advance')}

      >

        <WalletCards size={16}/>

        <span>ADVANCE</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='salary'?'active':''}`}

        onClick={()=>setWageTab('salary')}

      >

        <Calculator size={16}/>

        <span>SALARY</span>

      </button>

      <button

        type="button"

        className={`pill-tab-btn ${wageTab==='history'?'active':''}`}

        onClick={()=>setWageTab('history')}

      >

        <ReceiptText size={16}/>

        <span>SALARY HISTORY</span>

        {(() => { const ids = new Set(unitFilteredEmployees.map(e => e.id)); const count = salaryHistory.filter(s => ids.has(s.employeeId)).length; return count > 0 ? <span className="tab-pill-badge">{count}</span> : null; })()}

      </button>

      {allowReports&&<button

        type="button"

        className={`pill-tab-btn ${wageTab==='reports'?'active':''}`}

        onClick={()=>setWageTab('reports')}

      >

        <BarChart3 size={16}/>

        <span>REPORTS</span>

      </button>}

    </div>}

    {lastGeneratedSalary&&createPortal(
      <div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setLastGeneratedSalary(null)}>
        <div
          className="stock-modal entry-modal"
          role="dialog"
          aria-modal="true"
          style={{
            maxWidth: 460,
            padding: '22px 24px',
            borderRadius: 14,
            background: '#ffffff',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
            border: '1px solid #e2e8f0',
          }}
          onClick={e=>e.stopPropagation()}
        >
          <div style={{display:'flex',alignItems:'flex-start',gap:12,marginBottom:14}}>
            <div style={{width:42,height:42,borderRadius:10,background:'#ecfdf5',color:'#059669',display:'grid',placeItems:'center',flexShrink:0}}>
              <CheckCircle2 size={22}/>
            </div>
            <div>
              <h3 style={{margin:0,fontSize:17,fontWeight:700,color:'#0f172a'}}>Salary Slip Generated</h3>
              <p style={{margin:'4px 0 0',fontSize:13,color:'#475569'}}>
                Slip <strong>{lastGeneratedSalary.id}</strong> for <strong>{employees.find(e=>e.id===lastGeneratedSalary.employeeId)?.name||lastGeneratedSalary.employeeId}</strong>
              </p>
            </div>
          </div>

          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',marginBottom:18,fontSize:12.5}}>
            <div>
              <span style={{color:'#64748b',display:'block',fontSize:11,fontWeight:600}}>PERIOD</span>
              <strong>{displayDate(lastGeneratedSalary.from)} to {displayDate(lastGeneratedSalary.to)}</strong>
            </div>
            <div style={{textAlign:'right'}}>
              <span style={{color:'#64748b',display:'block',fontSize:11,fontWeight:600}}>NET PAID</span>
              <strong style={{fontSize:16,color:'#059669'}}>{money(lastGeneratedSalary.netPayable)}</strong>
            </div>
          </div>

          <div style={{display:'flex',justifyContent:'flex-end',gap:8,flexWrap:'wrap'}}>
            <SalarySmsAction
              payment={lastGeneratedSalary}
              name={employees.find(e=>e.id===lastGeneratedSalary.employeeId)?.name||lastGeneratedSalary.employeeId}
              phone={employees.find(e=>e.id===lastGeneratedSalary.employeeId)?.mobile}
              companyName={company.name}
            />
            <button
              type="button"
              className="primary"
              style={{margin:0}}
              onClick={()=>{const slip=lastGeneratedSalary;setLastGeneratedSalary(null);setViewHistory(slip);}}
            >
              <Printer size={15}/> View / Print Slip
            </button>
            <button type="button" className="outline" style={{margin:0}} onClick={()=>setLastGeneratedSalary(null)}>
              Close
            </button>
          </div>
        </div>
      </div>,
      document.body
    )}

    {wageTab==='work'&&<div className="inventory-line-tabs work-entry-tabs" role="tablist" aria-label="Work entry views">
      <button type="button" role="tab" aria-selected={workSubTab==='entry'} className={workSubTab==='entry'?'active':''} onClick={()=>setWorkSubTab('entry')}>Daily work entry</button>
      <button type="button" role="tab" aria-selected={workSubTab==='history'} className={workSubTab==='history'?'active':''} onClick={()=>setWorkSubTab('history')}>Daily work entry history</button>
      <button type="button" role="tab" aria-selected={workSubTab==='overtime'} className={workSubTab==='overtime'?'active':''} onClick={()=>setWorkSubTab('overtime')}>Overtime (OT)</button>
      <button type="button" role="tab" aria-selected={workSubTab==='summary'} className={workSubTab==='summary'?'active':''} onClick={()=>setWorkSubTab('summary')}>Staff work summary</button>
      <button type="button" role="tab" aria-selected={workSubTab==='sheet'} className={workSubTab==='sheet'?'active':''} onClick={()=>setWorkSubTab('sheet')}>Daily Work Sheet (Bulk)</button>
    </div>}

    {wageTab!=='masters'&&!(wageTab==='work'&&(workSubTab==='entry'||workSubTab==='sheet'))&&<div className="filterbar salary-filter compact-wage-filter" style={{flexDirection:'column',alignItems:'stretch',gap:10}}>
      <div style={{display:'grid',gridTemplateColumns:multiUnit?(periodCustom?'1.05fr 0.8fr 0.85fr 1.1fr 0.65fr 0.7fr 0.8fr 0.8fr':'1.1fr 0.85fr 0.9fr 1.2fr 0.75fr 0.8fr'):(periodCustom?'0.85fr 0.9fr 1.15fr 0.65fr 0.7fr 0.85fr 0.85fr':'0.95fr 1fr 1.35fr 0.75fr 0.85fr'),gap:10,alignItems:'end',width:'100%'}}>
        {multiUnit&&!activeUnit&&<label style={{minWidth:0}}>Garment Unit<select value={garmentUnitFilter} onChange={e=>{const u=e.target.value;setGarmentUnitFilter(u);if(employeeId){const cur=employees.find(x=>x.id===employeeId);const ok=u==='All'||(u==='__unassigned__'?!cur?.unit:cur?.unit===u);if(!ok){setEmployeeId('');}}}}><option value="All">All Units</option>{unitSettings.units.map(u=><option key={u} value={u}>{u}</option>)}<option value="__unassigned__">Unassigned</option></select></label>}
        <label style={{minWidth:0}}>Salary Type<select value={salaryTypeFilter} onChange={e=>{const st=e.target.value as 'All'|'Piece Rate'|'Daily Wage'|'Fixed Monthly';setSalaryTypeFilter(st);if(employeeId){const cur=employees.find(x=>x.id===employeeId);if(st!=='All'&&normalizeSalaryType(cur?.salaryType)!==st){setEmployeeId('');}}}}><option value="All">All Salary Types</option><option value="Piece Rate">Piece Rate</option><option value="Daily Wage">Daily Wage</option><option value="Fixed Monthly">Fixed Monthly</option></select></label>
        <label style={{minWidth:0}}>Search Staff<input type="text" placeholder="Search by name..." value={employeeSearch} onChange={e=>setEmployeeSearch(e.target.value)} style={{minWidth:0}}/></label>
        <label style={{minWidth:0}}>Employee<select value={employeeId} onChange={e=>{const id=e.target.value;setEmployeeId(id);}}><option value="">All Staff / Select employee</option>{filteredActiveStaff.map(e=><option value={e.id} key={e.id}>{e.name} ({e.type||'Staff'})</option>)}</select></label>
        {(()=>{
          const todayIso=new Date().toISOString().slice(0,10);
          const curYear=Number(todayIso.slice(0,4));
          const years=[curYear,curYear-1,curYear-2,curYear-3];
          const selYear=Number((from||todayIso).slice(0,4))||curYear;
          const selMonth=(from||todayIso).slice(5,7)||todayIso.slice(5,7);
          const applyYm=(y:number,m:string)=>{
            const ym=`${y}-${m}`;
            const endOfMonth=`${ym}-${String(new Date(y,Number(m),0).getDate()).padStart(2,'0')}`;
            setFrom(`${ym}-01`);
            setTo(ym===todayIso.slice(0,7)?todayIso:endOfMonth);
          };
          const months=[['01','Jan'],['02','Feb'],['03','Mar'],['04','Apr'],['05','May'],['06','Jun'],['07','Jul'],['08','Aug'],['09','Sep'],['10','Oct'],['11','Nov'],['12','Dec']];
          return <>
            <label style={{minWidth:0}}>Year<select value={selYear} onChange={e=>{const nextY=Number(e.target.value);const m=periodCustom?todayIso.slice(5,7):selMonth;setPeriodCustom(false);applyYm(nextY,m);}}>
              {years.map(y=><option key={y} value={y}>{y}</option>)}
            </select></label>
            <label style={{minWidth:0}}>Month<select value={periodCustom?'custom':selMonth} onChange={e=>{
              const val=e.target.value;
              if(val==='custom'){setPeriodCustom(true);return;}
              setPeriodCustom(false);
              applyYm(selYear,val);
            }}>
              {months.map(([num,label])=><option key={num} value={num}>{label}</option>)}
              <option value="custom">Custom</option>
            </select></label>
            {periodCustom&&<>
              <label style={{minWidth:0}}>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
              <label style={{minWidth:0}}>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
            </>}
          </>;
        })()}
      </div>
      {((wageTab==='work'&&workSubTab==='overtime')||wageTab==='advance'||(wageTab==='salary'&&salarySubTab==='individual'))&&<div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'flex-end',justifyContent:'flex-end',width:'100%'}}>
        {wageTab==='work'&&workSubTab==='overtime'&&<button type="button" className="primary" style={{margin:0}} onClick={()=>{setOtError(null);setOtModalRows([{key:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),employeeId:employeeId||'',hours:0,hourlyRate:employeeId?defaultOtRateFor(employeeId):0,remarks:''}]);}}><Plus size={16}/> Add Overtime (OT)</button>}
        {wageTab==='advance'&&<button className="primary" style={{margin:0}} onClick={()=>openAdvance()}><Plus size={16}/> Advance Payment</button>}
        {wageTab==="salary"&&salarySubTab==="individual"&&<>{salaryType==='Daily Wage'&&<label>Worked / Attendance Days<div style={{display:'flex',alignItems:'center',gap:6}}><input type="number" min="0" max="31" step="0.5" style={{width:'88px'}} value={workedDaysCount} onChange={e=>setDailyWorkedDaysOverride(Math.max(0,Number(e.target.value)||0))}/>{dailyWorkedDaysOverride!==null&&<button type="button" className="outline mini-action" title={`Reset to Attendance (${autoWorkedDaysCount}d)`} onClick={()=>setDailyWorkedDaysOverride(null)}>↺ {autoWorkedDaysCount}d</button>}</div></label>}{salaryType==='Fixed Monthly'&&<><label>Count By<select value={fixedCountMode} onChange={e=>{const next=e.target.value as 'absent'|'present';setFixedCountMode(next);if(next==='present'&&leaveDeductionMode==='None'){setLeaveDeductionMode('Auto');}}}><option value="absent">Absent Days</option><option value="present">Present Days</option></select></label>{fixedCountMode==='absent'?<label>Leave / Absent Days<input type="number" min="0" step="0.5" style={{width:'90px'}} value={leaveDays} onChange={e=>setLeaveDays(Math.max(0,Number(e.target.value)||0))}/></label>:<label>Present Days (/30)<input type="number" min="0" max="31" step="0.5" style={{width:'90px'}} value={Math.max(0,30-leaveDays)} onChange={e=>{const p=Math.max(0,Math.min(30,Number(e.target.value)||0));setLeaveDays(Math.max(0,30-p));setLeaveDeductionMode('Auto');}}/></label>}<label>Leave Deduction Option<select value={leaveDeductionMode} onChange={e=>setLeaveDeductionMode(e.target.value as LeaveDeductionMode)}><option value="None">No Deduction (Full Pay)</option><option value="Auto">Automatic (Sal / 30 per day)</option><option value="Manual">Manual Deduction Entry</option></select></label>{leaveDeductionMode==='Manual'&&<label>Deduct Amount (Rs.)<input type="number" min="0" style={{width:'110px'}} value={manualDeduction} onChange={e=>setManualDeduction(Number(e.target.value))}/></label>}</>}<label>Recover this month<input type="number" min="0" value={recover} onChange={e=>setRecover(Number(e.target.value))}/></label><label>Round Off (Rs.)<input type="number" min="0" step="0.01" value={roundOffAdjustment} onChange={e=>setRoundOffAdjustment(Math.max(0,Number(e.target.value)||0))}/></label><label>Payment mode<select value={mode} onChange={e=>setMode(e.target.value as "Cash"|"UPI"|"Bank")}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><div style={{ marginLeft: 'auto', display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}><button type="button" className="primary" style={{ margin: 0, whiteSpace: 'nowrap' }} onClick={()=>setShowWorkBreakdown(v=>!v)}><Calculator size={16}/> Calculate salary</button><button type="button" className={payModalOpen||showSalaryPayment ? "primary" : "outline"} style={{ margin: 0, whiteSpace: 'nowrap' }} onClick={()=>{if(!employeeId){return;}openPayModal();}} title="Open Salary payment popup"><ReceiptText size={16}/> Salary payment screen</button></div></>}
      </div>}
    </div>}

    {wageTab==='work'&&workSubTab==='summary'&&<StaffWorkPaySummary mode="work" employees={unitFilteredEmployees} workEntries={workEntries} workTypes={workTypes} advances={advances} salaryHistory={salaryHistory} attendance={attendance} overtimeEntries={overtimeEntries} company={company} unitLabel={multiUnit&&garmentUnitFilter!=='All'&&garmentUnitFilter!=='__unassigned__'?garmentUnitFilter:(multiUnit&&employeeId?employees.find(e=>e.id===employeeId)?.unit:undefined)} employeeId={employeeId} from={from} to={to} />}

    {wageTab==='work'&&workSubTab==='sheet'&&<DailyWorkSheetPanel
      employees={unitFilteredEmployees}
      workTypes={workTypes}
      company={company}
      unitLabel={multiUnit&&garmentUnitFilter!=='All'&&garmentUnitFilter!=='__unassigned__'?garmentUnitFilter:undefined}
      onSaveWorkEntries={entries=>{
        setWorkEntries(current=>{
          const created:WorkEntry[]=[];
          for(const item of entries){
            const wt=workTypes.find(w=>w.id===item.workTypeId)||defaultWorkTypes.find(w=>w.id===item.workTypeId);
            created.push({
              id:nextEntryId([...current,...created],'WRK'),
              date:item.date,
              employeeId:item.employeeId,
              workTypeId:item.workTypeId,
              quantity:item.quantity,
              remarks:item.remarks,
              rateSnapshot:wt?.rate,
            });
          }
          return [...created,...current];
        });
      }}
    />}

    {wageTab==='work'&&workSubTab==='entry'&&(()=>{
      const modeToggle=(
        <div className="all-staff-mode-switch" role="group" aria-label="Work entry mode">
          <button type="button" className={workEntryMode==='grid'?'active':''} onClick={()=>{setWorkEntryMode('grid');setWorkLinkMessage('');}}>All Staff Grid</button>
          <button type="button" className={workEntryMode==='single'?'active':''} onClick={()=>{setWorkEntryMode('single');setWorkLinkMessage('');}}>Single Staff</button>
        </div>
      );

      if(workEntryMode==='grid'){
        return <AllStaffWorkEntryGrid
          employees={activeStaff}
          workTypes={activeWorkTypes}
          workEntries={workEntries}
          paidSlipForEntry={paidSlipForEntry}
          workTypeCode={workTypeCode}
          money={money}
          modeToggle={modeToggle}
          errorMessage={workLinkMessage}
          unitFilterNode={multiUnit&&!activeUnit?<label className="all-staff-field"><span>Garment Unit</span><select value={garmentUnitFilter} onChange={e=>setGarmentUnitFilter(e.target.value)}><option value="All">All Units</option>{unitSettings.units.map(u=><option key={u} value={u}>{u}</option>)}<option value="__unassigned__">Unassigned</option></select></label>:undefined}
          onSaveBatch={(batchDate,rows)=>{
            const newEntries:WorkEntry[]=[];
            const savedDetails:{workType:string;qty:number;rate:number;amount:number;remarks:string}[]=[];
            const savedStaffNames:string[]=[];
            for(const row of rows){
              const empName=activeStaff.find(e=>e.id===row.employeeId)?.name||row.employeeId;
              const wt=activeWorkTypes.find(w=>w.id===row.workTypeId);
              const rate=wt?.rate||0;
              savedStaffNames.push(empName);
              newEntries.push({id:'',date:batchDate,employeeId:row.employeeId,workTypeId:row.workTypeId,quantity:row.quantity,remarks:'',rateSnapshot:rate});
              savedDetails.push({workType:`${empName} · ${wt?`${workTypeCode(wt)} - ${wt.name}`:row.workTypeId}`,qty:row.quantity,rate,amount:rate*row.quantity,remarks:'-'});
            }
            if(newEntries.length){
              setWorkEntries(current=>{
                let next=[...current];
                for(const item of [...newEntries].reverse()){
                  next=[{...item,id:nextEntryId(next,'DW')},...next];
                }
                return next;
              });
              const uniqueNames=Array.from(new Set(savedStaffNames));
              setWorkLinkMessage('');
              setWorkSavedPopup({
                date:batchDate,
                employeeName:uniqueNames.length===1?uniqueNames[0]:`${uniqueNames.length} Staff (${uniqueNames.join(', ')})`,
                rows:savedDetails,
              });
            }
            return true;
          }}
        />;
      }

      const updateCard=(cardKey:string,patch:Partial<StaffWorkCardDraft>)=>setStaffWorkCards(cards=>cards.map(c=>c.key===cardKey?{...c,...patch}:c));
      const updateCardRow=(cardKey:string,rowKey:string,patch:Partial<WorkRowDraft>)=>setStaffWorkCards(cards=>cards.map(c=>c.key===cardKey?{...c,rows:c.rows.map(r=>r.key===rowKey?{...r,...patch}:r)}:c));
      const addCardRow=(cardKey:string)=>setStaffWorkCards(cards=>cards.map(c=>c.key===cardKey?{...c,rows:[...c.rows,emptyWorkRow()]}:c));
      const removeCardRow=(cardKey:string,rowKey:string)=>setStaffWorkCards(cards=>cards.map(c=>c.key===cardKey?{...c,rows:c.rows.filter(r=>r.key!==rowKey)}:c));
      const addStaffCard=()=>setStaffWorkCards(cards=>[...cards,emptyStaffWorkCard(cards[cards.length-1]?.date)]);
      const nextCardDate=(baseDate?:string)=>{
        const base=baseDate||new Date().toISOString().slice(0,10);
        const [y,m,d]=base.split('-').map(Number);
        return (y&&m&&d)?new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10):base;
      };
      const addSameStaffCard=()=>setStaffWorkCards(cards=>{
        const last=cards[cards.length-1];
        return [...cards,{...emptyStaffWorkCard(nextCardDate(last?.date)),employeeId:last?.employeeId||''}];
      });
      const addNextDayCard=()=>setStaffWorkCards(cards=>{
        const last=cards[cards.length-1];
        const nextDate=nextCardDate(last?.date);
        const copiedRows=last?.rows?.length?last.rows.map(r=>({key:crypto.randomUUID(),workTypeId:r.workTypeId,quantity:0,remarks:''})):[emptyWorkRow()];
        return [...cards,{key:crypto.randomUUID(),date:nextDate,employeeId:last?.employeeId||'',jobId:'',operationId:'',rows:copiedRows,otDraft:null}];
      });
      const removeStaffCard=(cardKey:string)=>setStaffWorkCards(cards=>cards.length>1?cards.filter(c=>c.key!==cardKey):cards);

      let grandQty=0;
      let grandOtHours=0;
      let grandAmount=0;
      let totalRowCount=0;
      for(const c of staffWorkCards){
        totalRowCount+=c.rows.length;
        grandQty+=c.rows.reduce((s,r)=>s+(Number(r.quantity)||0),0);
        const otAmt=c.otDraft?Math.round((Number(c.otDraft.hours)||0)*(Number(c.otDraft.hourlyRate)||0)*100)/100:0;
        grandOtHours+=c.otDraft?(Number(c.otDraft.hours)||0):0;
        grandAmount+=c.rows.reduce((s,r)=>{const wt=activeWorkTypes.find(w=>w.id===r.workTypeId);return s+(wt?.rate||0)*(Number(r.quantity)||0);},0)+otAmt;
      }

      const normalizeSalaryType=(raw?:string):'Piece Rate'|'Daily Wage'|'Fixed Monthly'=>{const s=(raw||'').toLowerCase();if(s.includes('month')||s.includes('fixed'))return 'Fixed Monthly';if(s.includes('daily')||s.includes('wage'))return 'Daily Wage';return 'Piece Rate';};
      const entryStaffOptions=activeStaff.filter(e=>normalizeSalaryType(e.salaryType)==='Piece Rate');

      const topSelectStyle:React.CSSProperties={padding:'8px 12px',borderRadius:8,border:'1px solid #cbd5e1',background:'#fff',fontSize:13,fontWeight:500,color:'#0f172a',minHeight:38};
      const topLabelStyle:React.CSSProperties={display:'inline-flex',alignItems:'center',gap:8,fontSize:12.5,fontWeight:600,color:'#334155',margin:0,whiteSpace:'nowrap'};

      return <article className="card salary-panel daily-work-entry-panel compact-work-entry">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'nowrap',marginBottom:14}}>
          <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'nowrap',minWidth:0}}>
            {multiUnit&&!activeUnit&&<label style={topLabelStyle}>Garment Unit<select style={{...topSelectStyle,maxWidth:210}} value={garmentUnitFilter} onChange={e=>setGarmentUnitFilter(e.target.value)}><option value="All">All Units</option>{unitSettings.units.map(u=><option key={u} value={u}>{u}</option>)}<option value="__unassigned__">Unassigned</option></select></label>}
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'nowrap',marginLeft:'auto',flexShrink:0}}>
            <VoiceWorkEntryButton
              employees={entryStaffOptions}
              workTypes={activeWorkTypes}
              onApply={res=>{
                setStaffWorkCards(cards=>{
                  const first=cards[0]||emptyStaffWorkCard();
                  const nextFirst:StaffWorkCardDraft={
                    ...first,
                    ...(res.employeeId?{employeeId:res.employeeId}:{}),
                    ...(res.date?{date:res.date}:{}),
                    ...(res.rows.length>0?{rows:res.rows.map(r=>({key:crypto.randomUUID(),workTypeId:r.workTypeId,quantity:r.quantity,remarks:r.remarks}))}:{}),
                    ...(first.otDraft&&res.employeeId?{otDraft:{...first.otDraft,hourlyRate:defaultOtRateFor(res.employeeId)}}:{}),
                  };
                  return [nextFirst,...cards.slice(1)];
                });
                if(res.employeeId)setEmployeeId(res.employeeId);
              }}
            />
            <button type="button" className="outline" onClick={addNextDayCard}><Plus size={15}/> Add Next Day</button>
            <button type="button" className="outline" onClick={addSameStaffCard}><Plus size={15}/> Add Same Staff</button>
            <button type="button" className="outline" onClick={addStaffCard}><Plus size={15}/> Add Another Staff</button>
            {modeToggle}
          </div>
        </div>
        {workLinkMessage&&<p className="stock-form-error" role="alert">{workLinkMessage}</p>}

        <div style={{display:'grid',gap:14}}>
          {staffWorkCards.map((card,cardIdx)=>{
            const cardJob=jobWork?.jobs.find(job=>job.id===card.jobId);
            const cardOps=cardJob?.operations.filter(op=>operationCompleted(cardJob,op.id)<op.target)||[];
            const cardQty=card.rows.reduce((s,r)=>s+(Number(r.quantity)||0),0);
            const cardOtAmt=card.otDraft?Math.round((Number(card.otDraft.hours)||0)*(Number(card.otDraft.hourlyRate)||0)*100)/100:0;
            const cardAmt=card.rows.reduce((s,r)=>{const wt=activeWorkTypes.find(w=>w.id===r.workTypeId);return s+(wt?.rate||0)*(Number(r.quantity)||0);},0)+cardOtAmt;
            const cardStaffName=activeStaff.find(e=>e.id===card.employeeId)?.name;

            return <section key={card.key} style={{border:'1.5px solid #93c5fd',borderRadius:10,background:'#fff',overflow:'hidden',boxShadow:'0 1px 3px rgba(30,58,138,0.06)'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,padding:'10px 14px',background:'#eff6ff',borderBottom:'1px solid #bfdbfe',flexWrap:'wrap'}}>
                <div style={{display:'flex',alignItems:'center',gap:8,fontWeight:700,fontSize:13.5}}>
                  <span style={{background:'#ccfbf1',color:'#0f766e',padding:'2px 8px',borderRadius:999,fontSize:11,fontWeight:700}}>Staff #{cardIdx+1}</span>
                  <span>{cardStaffName||'Select Employee'}</span>
                </div>
                <div style={{display:'flex',alignItems:'center',gap:10}}>
                  <span style={{fontSize:12.5,fontWeight:700,color:'#0f766e'}}>Subtotal: {cardQty} pcs{card.otDraft&&card.otDraft.hours>0?` · ${card.otDraft.hours} OT hrs`:''} · {money(cardAmt)}</span>
                  {staffWorkCards.length>1&&<button type="button" className="outline mini-action" aria-label={`Remove Staff #${cardIdx+1}`} onClick={()=>removeStaffCard(card.key)}><Trash2 size={14}/> Remove Staff</button>}
                </div>
              </div>

              <div style={{padding:'12px 14px',display:'grid',gap:10}}>
                <div className="compact-work-meta">
                  <label>Date<input type="date" value={card.date} onChange={e=>updateCard(card.key,{date:e.target.value})}/></label>
                  <label>Employee<select value={card.employeeId} onChange={e=>{const id=e.target.value;const lastWt=id?workEntries.find(w=>w.employeeId===id&&activeWorkTypes.some(wt=>wt.id===w.workTypeId))?.workTypeId:'';const nextRows=lastWt&&card.rows.length>0&&!card.rows[0].workTypeId?card.rows.map((r,i)=>i===0?{...r,workTypeId:lastWt}:r):card.rows;updateCard(card.key,{employeeId:id,rows:nextRows,...(card.otDraft?{otDraft:{...card.otDraft,hourlyRate:defaultOtRateFor(id)}}:{})});if(cardIdx===0&&id)setEmployeeId(id);}}><option value="">Select employee</option>{entryStaffOptions.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label>
                </div>

                {jobWork&&jobWork.jobs.some(job=>jobStatus(job)!=='Completed'&&(!multiUnit||!activeUnit||(activeUnit==='__common__'?!job.garmentUnit:job.garmentUnit===activeUnit)))&&<div className="work-job-fields" style={{margin:0}}><label>Job Card (optional)<select value={card.jobId} onChange={e=>{updateCard(card.key,{jobId:e.target.value,operationId:''});setWorkLinkMessage('')}}><option value="">General work</option>{jobWork.jobs.filter(job=>jobStatus(job)!=='Completed'&&(!multiUnit||!activeUnit||(activeUnit==='__common__'?!job.garmentUnit:job.garmentUnit===activeUnit))).map(job=><option key={job.id} value={job.id}>{job.reference} · {job.party||'Common Stock'} · {job.garment} / {job.size}{job.colour?` / ${job.colour}`:''}</option>)}</select></label>{cardJob&&<label>Job operation<select value={card.operationId} onChange={e=>{const operation=cardOps.find(row=>row.id===e.target.value);const workType=activeWorkTypes.find(row=>row.id===operation?.workTypeId||row.name.toLowerCase()===operation?.name.toLowerCase());updateCard(card.key,{operationId:e.target.value,rows:card.rows.map((r,i)=>i===0?{...r,workTypeId:workType?.id||''}:r)});}}><option value="">Select operation</option>{cardOps.map(operation=><option key={operation.id} value={operation.id}>{operation.name} — {operationAvailable(cardJob,operation.id,card.date)} available now / {operation.target-operationCompleted(cardJob,operation.id)} remaining</option>)}</select></label>}{cardJob&&<p className="work-job-details">{cardJob.party||'Common Stock'} · {cardJob.garment} / {cardJob.size}{cardJob.colour?` / ${cardJob.colour}`:''} · Saved work updates job progress and salary together. Enter each completion once.</p>}</div>}

                <div className="compact-work-rows">
                  {card.rows.map((row,index)=>{
                    const wt=activeWorkTypes.find(w=>w.id===row.workTypeId);
                    const rate=wt?.rate||0;
                    const qty=Number(row.quantity)||0;
                    return <div className="compact-work-row" key={row.key}>
                      <label>Work code<select value={row.workTypeId} onChange={e=>updateCardRow(card.key,row.key,{workTypeId:e.target.value})}><option value="">Code</option>{activeWorkTypes.map(w=><option value={w.id} key={w.id}>{workTypeCode(w)}</option>)}</select></label>
                      <label>Work type<select value={row.workTypeId} onChange={e=>updateCardRow(card.key,row.key,{workTypeId:e.target.value})}><option value="">Select work type</option>{activeWorkTypes.map(w=><option value={w.id} key={w.id}>{workTypeCode(w)} - {w.name} - {money(w.rate)} / {w.unit}</option>)}</select></label>
                      <label>Quantity<input type="number" min="0" placeholder="0" max={cardJob?operationAvailable(cardJob,card.operationId,card.date):undefined} value={row.quantity||''} onChange={e=>updateCardRow(card.key,row.key,{quantity:Number(e.target.value)||0})}/></label>
                      <div className="work-entry-total"><span>Total Amount</span><strong>{rate>0&&qty>0?`${rate} × ${qty} = ${money(rate*qty)}`:money(0)}</strong></div>
                      <label>Remarks<input value={row.remarks} onChange={e=>updateCardRow(card.key,row.key,{remarks:e.target.value})} placeholder="Notes (optional)"/></label>
                      <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index+1}`} disabled={card.rows.length===1} onClick={()=>removeCardRow(card.key,row.key)}><Trash2 size={15}/></button>
                    </div>;
                  })}
                </div>

                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                    <button type="button" className="outline" onClick={()=>addCardRow(card.key)}><Plus size={15}/> Add Work Row</button>
                    <label style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12.5,fontWeight:600,cursor:'pointer',padding:'6px 10px',border:'1px solid #e2e8f0',borderRadius:8,background:'#f8fafc'}}>
                      <input type="checkbox" checked={card.otDraft!==null} onChange={e=>{
                        if(e.target.checked){updateCard(card.key,{otDraft:{hours:0,hourlyRate:card.employeeId?defaultOtRateFor(card.employeeId):0,remarks:''}});}
                        else{updateCard(card.key,{otDraft:null});}
                      }}/>
                      <Clock size={14}/> Add OT (Optional)
                    </label>
                  </div>
                </div>

                {card.otDraft&&(
                  <div className="form-grid" style={{padding:'10px 12px',border:'1px solid #e2e8f0',borderRadius:8,background:'#f8fafc',gridTemplateColumns:'repeat(4,minmax(0,1fr))'}}>
                    <label>OT Hours<input type="number" min="0.25" step="0.25" placeholder="e.g. 2.5" value={card.otDraft.hours||''} onChange={e=>updateCard(card.key,{otDraft:{...card.otDraft!,hours:Number(e.target.value)||0}})}/></label>
                    <label>Hourly Rate (Rs./hr)<input type="number" min="1" step="1" placeholder="e.g. 100" value={card.otDraft.hourlyRate||''} onChange={e=>updateCard(card.key,{otDraft:{...card.otDraft!,hourlyRate:Number(e.target.value)||0}})}/></label>
                    <label>OT Amount<div className="readonly-field"><strong>{money(cardOtAmt)}</strong></div></label>
                    <label>OT Remarks<input value={card.otDraft.remarks} placeholder="Optional" onChange={e=>updateCard(card.key,{otDraft:{...card.otDraft!,remarks:e.target.value}})}/></label>
                  </div>
                )}
              </div>
            </section>;
          })}
        </div>

        <div className="compact-work-actions" style={{marginTop:14}}>
          <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
            <button type="button" className="outline" onClick={addNextDayCard}><Plus size={15}/> Add Next Day</button>
            <button type="button" className="outline" onClick={addSameStaffCard}><Plus size={15}/> Add Same Staff</button>
            <button type="button" className="outline" onClick={addStaffCard}><Plus size={15}/> Add Another Staff</button>
          </div>
          <div className="compact-work-grand">Grand Total ({staffWorkCards.length} Staff · {totalRowCount} {totalRowCount===1?'Row':'Rows'}): <strong>{grandQty} pcs</strong>{grandOtHours>0?` · ${grandOtHours} OT hrs`:''} · <strong>{money(grandAmount)}</strong></div>
          <button type="button" className="primary" onClick={addWorkEntry}><Plus size={16}/> {staffWorkCards.length===1&&totalRowCount===1?'Save Work Entry':`Save All (${staffWorkCards.length} Staff)`}</button>
        </div>
      </article>;
    })()}

    {wageTab==='work'&&workSubTab==='overtime'&&(()=>{
      const filteredOt=overtimeEntries.filter(ot=>(!employeeId||ot.employeeId===employeeId)&&matchesUnit(ot.employeeId)&&matchesSalaryType(ot.employeeId)&&inRange(ot.date,from,to));
      const totalHours=Math.round(filteredOt.reduce((s,ot)=>s+ot.hours,0)*100)/100;
      const totalAmt=Math.round(filteredOt.reduce((s,ot)=>s+ot.amount,0)*100)/100;
      const staffCount=new Set(filteredOt.map(ot=>ot.employeeId)).size;
      const saveOtModal=()=>{
        if(!otModalRows||!otModalRows.length)return;
        for(let i=0;i<otModalRows.length;i++){
          const r=otModalRows[i];
          if(!r.date||!r.employeeId||!Number.isFinite(r.hours)||r.hours<=0||!Number.isFinite(r.hourlyRate)||r.hourlyRate<=0){
            setOtError(`Row #${i+1}: enter date, employee, OT hours, and hourly rate greater than zero.`);
            return;
          }
        }
        const created:OvertimeEntry[]=otModalRows.map(r=>({
          id:`OT-${Date.now().toString().slice(-6)}-${Math.floor(100+Math.random()*900)}`,
          date:r.date,
          employeeId:r.employeeId,
          hours:r.hours,
          hourlyRate:r.hourlyRate,
          amount:Math.round(r.hours*r.hourlyRate*100)/100,
          remarks:r.remarks.trim(),
          createdAt:new Date().toISOString(),
        }));
        setOvertimeEntries(current=>[...created.reverse(),...current]);
        setOtModalRows(null);
        setOtError(null);
      };
      return <>
        <Stats values={[
          ['OT Entries',String(filteredOt.length),employeeId?'for selected staff':'all staff'],
          ['Total OT Hours',`${totalHours} hrs`,'in selected period'],
          ['Total OT Amount',money(totalAmt),'added to gross salary'],
          ['Staff with OT',String(staffCount),'distinct staff'],
        ]}/>
        <Table paged sortable title="Overtime (OT) History" copy="Hourly overtime entries in the selected date range" headers={['DATE','EMPLOYEE','OT HOURS','HOURLY RATE','AMOUNT','REMARKS']} rows={filteredOt.map(ot=>[displayDate(ot.date),employees.find(e=>e.id===ot.employeeId)?.name||ot.employeeId,`${ot.hours} hrs`,money(ot.hourlyRate),money(ot.amount),ot.remarks||'-'])} actions={cells=>{
          const idx=filteredOt.findIndex(ot=>displayDate(ot.date)===cells[0]&&(employees.find(e=>e.id===ot.employeeId)?.name||ot.employeeId)===cells[1]&&`${ot.hours} hrs`===cells[2]&&money(ot.amount)===cells[4]);
          const ot=idx>=0?filteredOt[idx]:undefined;
          return ot?<div style={{display:'flex',gap:6}}><button type="button" className="outline mini-action" onClick={()=>{const paid=paidSlipForEntry(ot.employeeId,ot.date);if(paid){setWorkProtectedNotice({title:'Cannot Edit Paid Overtime',message:`This overtime entry is already included in recorded salary slip ${paid.id} (${displayDate(paid.from)} to ${displayDate(paid.to)}). Delete that salary slip first if you need to edit it.`});return;}setEditOt({...ot});}}><Pencil size={13}/> Edit</button><button type="button" className="outline mini-action danger" onClick={()=>{const paid=paidSlipForEntry(ot.employeeId,ot.date);if(paid){setWorkProtectedNotice({title:'Cannot Delete Paid Overtime',message:`This overtime entry is already included in recorded salary slip ${paid.id} (${displayDate(paid.from)} to ${displayDate(paid.to)}). Delete that salary slip first if you need to delete it.`});return;}setDeleteOt(ot);}}><Trash2 size={13}/> Delete</button></div>:null;
        }}/>
        {otModalRows&&createPortal((()=>{
          const modalHours=Math.round(otModalRows.reduce((s,r)=>s+(Number(r.hours)||0),0)*100)/100;
          const modalAmt=Math.round(otModalRows.reduce((s,r)=>s+(Number(r.hours)||0)*(Number(r.hourlyRate)||0),0)*100)/100;
          const updateOtRow=(key:string,patch:Partial<OtModalRow>)=>setOtModalRows(rows=>rows?rows.map(r=>r.key===key?{...r,...patch}:r):rows);
          const otModalStaff=activeStaff.filter(e=>otModalSalaryType==='All'||normalizeSalaryType(e.salaryType)===otModalSalaryType);
          const otFilterSelectStyle:React.CSSProperties={padding:'7px 10px',borderRadius:8,border:'1px solid #cbd5e1',background:'#fff',fontSize:12.5,fontWeight:500,color:'#0f172a',minHeight:34};
          const otFilterLabelStyle:React.CSSProperties={display:'inline-flex',alignItems:'center',gap:8,fontSize:12.5,fontWeight:600,color:'#334155',margin:0,whiteSpace:'nowrap'};
          return <div className="stock-modal-overlay bom-modal-overlay">
            <section className="card measurement-form bom-template-modal" style={{maxWidth:1020,width:'96vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Add Overtime (OT)" onClick={e=>e.stopPropagation()}>
              <div className="form-title" style={{margin:0,padding:'16px 20px',background:'#dbeafe',borderBottom:'1px solid #93c5fd'}}>
                <div><h2 style={{margin:0,color:'#1e3a8a'}}>Add Overtime (OT)</h2><p style={{margin:'3px 0 0',color:'#1e40af'}}>Add one or multiple OT entries across different dates or staff. Hourly rate auto-fills if previously entered and stays editable.</p></div>
                <button type="button" className="bom-modal-close" aria-label="Close" onClick={()=>setOtModalRows(null)}><X size={20}/></button>
              </div>
              <div style={{padding:'14px 20px',maxHeight:'68vh',overflowY:'auto',display:'grid',gap:12}}>
                <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
                  {multiUnit&&!activeUnit&&<label style={otFilterLabelStyle}>Garment Unit<select style={{...otFilterSelectStyle,maxWidth:210}} value={garmentUnitFilter} onChange={e=>setGarmentUnitFilter(e.target.value)}><option value="All">All Units</option>{unitSettings.units.map(u=><option key={u} value={u}>{u}</option>)}<option value="__unassigned__">Unassigned</option></select></label>}
                  <label style={otFilterLabelStyle}>Salary Type<select style={otFilterSelectStyle} value={otModalSalaryType} onChange={e=>setOtModalSalaryType(e.target.value as 'All'|'Piece Rate'|'Daily Wage'|'Fixed Monthly')}><option value="All">All Types</option><option value="Piece Rate">Piece Rate</option><option value="Daily Wage">Daily Wage</option><option value="Fixed Monthly">Fixed Monthly</option></select></label>
                </div>
                <div style={{overflowX:'auto'}}>
                  <table className="data-table" style={{width:'100%',minWidth:0}}>
                    <thead><tr><th style={{width:135}}>Date</th><th style={{width:185}}>Employee</th><th style={{width:120}}>OT Hours</th><th style={{width:115}}>Hourly Rate</th><th style={{width:95}}>Amount</th><th style={{width:165}}>Remarks</th><th style={{width:56,textAlign:'center'}}>Action</th></tr></thead>
                    <tbody>
                      {otModalRows.map((row,idx)=>{
                        const rowAmt=Math.round((Number(row.hours)||0)*(Number(row.hourlyRate)||0)*100)/100;
                        const inputStyle={width:'100%',border:'1px solid #dce3e0',borderRadius:7,background:'white',padding:'7px 9px',font:"12px 'DM Sans'",color:'#273a35',boxSizing:'border-box' as const};
                        return <tr key={row.key}>
                          <td><input type="date" style={inputStyle} value={row.date} onChange={e=>updateOtRow(row.key,{date:e.target.value})}/></td>
                          <td><select style={inputStyle} value={row.employeeId} onChange={e=>{const id=e.target.value;updateOtRow(row.key,{employeeId:id,hourlyRate:id?defaultOtRateFor(id):0});}}><option value="">Select staff</option>{otModalStaff.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></td>
                          <td><input type="number" min="0.25" step="0.25" placeholder="2.5" style={inputStyle} value={row.hours||''} onChange={e=>updateOtRow(row.key,{hours:Number(e.target.value)||0})}/></td>
                          <td><input type="number" min="1" step="1" placeholder="100" style={inputStyle} value={row.hourlyRate||''} onChange={e=>updateOtRow(row.key,{hourlyRate:Number(e.target.value)||0})}/></td>
                          <td style={{whiteSpace:'nowrap'}}><strong>{money(rowAmt)}</strong></td>
                          <td><input style={inputStyle} placeholder="Optional" value={row.remarks} onChange={e=>updateOtRow(row.key,{remarks:e.target.value})}/></td>
                          <td style={{textAlign:'center'}}><button type="button" className="outline mini-action danger" disabled={otModalRows.length===1} onClick={()=>setOtModalRows(rows=>rows?rows.filter((_,i)=>i!==idx):rows)}><Trash2 size={13}/></button></td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>
                {otError&&<p className="stock-form-error" role="alert" style={{marginTop:4}}>{otError}</p>}
              </div>
              <div className="form-actions" style={{padding:'12px 20px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                <button type="button" className="outline" onClick={()=>{const last=otModalRows[otModalRows.length-1];setOtModalRows(rows=>rows?[...rows,{key:crypto.randomUUID(),date:last?.date||new Date().toISOString().slice(0,10),employeeId:last?.employeeId||'',hours:0,hourlyRate:last?.hourlyRate||0,remarks:''}]:rows);}}><Plus size={14}/> Add Row</button>
                <div style={{display:'flex',alignItems:'center',gap:12}}>
                  <span style={{fontSize:13}}>Total: <strong>{modalHours} hrs</strong> · <strong>{money(modalAmt)}</strong></span>
                  <button type="button" className="outline" onClick={()=>setOtModalRows(null)}>Cancel</button>
                  <button type="button" className="primary" onClick={saveOtModal}><Save size={14}/> {otModalRows.length===1?'Save Overtime (OT)':`Save ${otModalRows.length} OT Entries`}</button>
                </div>
              </div>
            </section>
          </div>;
        })(),document.body)}
      </>;
    })()}

    {wageTab==='work'&&workSubTab==='history'&&<><article className="card jobs module-table editable-work-report"><div className="cardhead"><div><h2>Daily work entry history</h2><p>Use Actions to view, edit or delete an entry.</p></div></div><table><thead><tr><th>DATE</th><th>EMPLOYEE</th><th>WORK TYPE</th><th>QUANTITY</th><th>RATE</th><th>AMOUNT</th><th>REMARKS</th><th>ACTION</th></tr></thead><tbody>{pagedWorkRows.map(renderWorkEntryRow)}{!workRows.length&&<tr><td colSpan={8}>No work entries found for this employee and date range.</td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {workRows.length?((workReportPage-1)*workReportPageSize)+1:0}-{Math.min(workReportPage*workReportPageSize,workRows.length)} of {workRows.length} work entries</span><div className="pager"><label>Rows<select value={workReportPageSize} onChange={e=>{setWorkReportPageSize(Number(e.target.value));setWorkReportPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={workReportPage===1} onClick={()=>setWorkReportPage(page=>Math.max(1,page-1))}>Prev</button><span>Page {workReportPage} / {workReportPageCount}</span><button className="outline" disabled={workReportPage===workReportPageCount} onClick={()=>setWorkReportPage(page=>Math.min(workReportPageCount,page+1))}>Next</button></div></div></article><article className="card jobs module-table"><div className="cardhead"><div><h2>Employee work summary</h2><p>Work-type-wise salary calculation for the selected employee and date range</p></div></div><table><thead><tr><th>WORK TYPE</th><th>TOTAL QTY</th><th>RATE</th><th>TOTAL AMOUNT</th></tr></thead><tbody>{pagedSummary.map(s=><tr key={s.name}><td><strong>{s.name}</strong></td><td>{String(s.qty)}</td><td>{s.mixed?'Mixed rates':money(s.rate)}</td><td>{money(s.amount)}</td></tr>)}{!summary.length&&<tr><td colSpan={4}>No summary found for this employee and date range.</td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {summary.length?((summaryPage-1)*summaryPageSize)+1:0}-{Math.min(summaryPage*summaryPageSize,summary.length)} of {summary.length} work types</span><div className="pager"><label>Rows<select value={summaryPageSize} onChange={e=>{setSummaryPageSize(Number(e.target.value));setSummaryPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={summaryPage===1} onClick={()=>setSummaryPage(page=>Math.max(1,page-1))}>Prev</button><span>Page {summaryPage} / {summaryPageCount}</span><button className="outline" disabled={summaryPage===summaryPageCount} onClick={()=>setSummaryPage(page=>Math.min(summaryPageCount,page+1))}>Next</button></div></div></article></>}

    {confirmAdvanceDelete&&createPortal(<div className="stock-modal-overlay advance-modal-overlay"><article className="card advance-entry-modal advance-delete-confirm" role="alertdialog" aria-modal="true" aria-label="Confirm advance deletion" onClick={event=>event.stopPropagation()}><h2>Delete advance?</h2><p>Delete {confirmAdvanceDelete.id} for {money(confirmAdvanceDelete.amount)}?</p><button className="outline" onClick={()=>setConfirmAdvanceDelete(null)}>Cancel</button><button className="primary" onClick={()=>{if(advanceUsed(confirmAdvanceDelete)){setAdvanceNotice('This advance is already used in a recorded salary and cannot be deleted.');}else{setAdvances(current=>current.filter(row=>row.id!==confirmAdvanceDelete.id));setAdvanceNotice('Advance deleted.');}setConfirmAdvanceDelete(null);}}>Delete</button></article></div>,document.body)}

    {wageTab==='advance'&&(()=>{
      const filteredAdvs=advances.filter(entry=>(!employeeId||entry.employeeId===employeeId)&&matchesUnit(entry.employeeId)&&matchesSalaryType(entry.employeeId)&&inRange(entry.date,from,to));
      const recoveryMap=new Map<string,{recovered:number;pending:number;records:{slipId:string;paidDate:string;period:string;amount:number}[]}>();
      const empIds=Array.from(new Set(advances.map(a=>a.employeeId)));
      for(const empId of empIds){
        const empAdvs=advances.filter(a=>a.employeeId===empId).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
        const empSlips=salaryHistory.filter(s=>s.employeeId===empId&&(s.recover||0)>0).slice().sort((a,b)=>a.paidDate.localeCompare(b.paidDate)||a.id.localeCompare(b.id));
        const slipRem=empSlips.map(s=>({slip:s,rem:s.recover||0}));
        for(const adv of empAdvs){
          let need=adv.amount;
          const recs:{slipId:string;paidDate:string;period:string;amount:number}[]=[];
          for(const item of slipRem){
            if(need<=0)break;
            if(item.rem<=0)continue;
            const take=Math.min(need,item.rem);
            need-=take;item.rem-=take;
            recs.push({slipId:item.slip.id,paidDate:item.slip.paidDate,period:`${displayDate(item.slip.from)} to ${displayDate(item.slip.to)}`,amount:Math.round(take*100)/100});
          }
          const recTotal=Math.round((adv.amount-need)*100)/100;
          recoveryMap.set(adv.id,{recovered:recTotal,pending:Math.max(0,Math.round(need*100)/100),records:recs});
        }
      }
      const totalAdvPaid=filteredAdvs.reduce((s,a)=>s+a.amount,0);
      const totalAdvRecovered=filteredAdvs.reduce((s,a)=>s+(recoveryMap.get(a.id)?.recovered||0),0);
      const totalAdvPending=Math.max(0,Math.round((totalAdvPaid-totalAdvRecovered)*100)/100);
      const viewingAdvInfo=advanceModal==='view'&&advanceEditId?recoveryMap.get(advanceEditId):undefined;
      return <section className="advance-history-view">
        <Stats values={[
          ['Total Advance Paid',money(totalAdvPaid),`${filteredAdvs.length} advance${filteredAdvs.length===1?'':'s'}`],
          ['Recovered in Salary',money(totalAdvRecovered),'deducted across slips'],
          ['Pending Balance',money(totalAdvPending),'remaining to recover'],
        ]}/>
        <p role="status">{advanceNotice}</p>
        <Table paged sortable title="Advance payment history" copy="Employee advances, salary recoveries, and pending balance in the selected date range" headers={['ADVANCE','DATE','EMPLOYEE','ADVANCE PAID','RECOVERED','PENDING BALANCE','MODE','REMARKS']} rows={filteredAdvs.map(entry=>{
          const info=recoveryMap.get(entry.id)||{recovered:0,pending:entry.amount,records:[]};
          return [entry.id,entry.date,employees.find(employee=>employee.id===entry.employeeId)?.name||entry.employeeId,money(entry.amount),money(info.recovered),money(info.pending),entry.mode,entry.remarks||'-'];
        })} actions={cells=>{const entry=advances.find(row=>row.id===cells[0]);return entry?<div className="advance-actions"><button className="outline" aria-expanded={advanceAction===entry.id} onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();setAdvanceMenuPos({top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-135)),left:Math.max(8,Math.min(rect.right-140,window.innerWidth-148))});setAdvanceAction(advanceAction===entry.id?null:entry.id);}}>Actions ▾</button>{advanceAction===entry.id&&createPortal(<div className="advance-menu-backdrop" onClick={()=>setAdvanceAction(null)}><div className="advance-action-menu" style={{position:'fixed',top:advanceMenuPos.top,left:advanceMenuPos.left,right:'auto'}} onClick={event=>event.stopPropagation()}><button onClick={()=>openAdvance(entry,true)}>View</button><button onClick={()=>{if(advanceUsed(entry)){setAdvanceAction(null);setAdvanceNotice('This advance is already used in a recorded salary and cannot be edited.');}else openAdvance(entry);}}>Edit</button><button onClick={()=>deleteAdvance(entry)}>Delete</button></div></div>,document.body)}</div>:null;}}/>
        {advanceModal&&createPortal(<div className="stock-modal-overlay advance-modal-overlay"><article className="card salary-panel advance-entry-modal" role="dialog" aria-modal="true" aria-label="Advance payment" onClick={event=>event.stopPropagation()}><div className="cardhead"><div><h2>{advanceModal==='view'?'Advance Payment & Recovery Details':'Advance payment'}</h2><p>{advanceModal==='view'?'Advance amount, salary recovery breakdown, and pending balance.':'Add employee advance here. It is not deducted until recovery is entered in salary.'}</p></div><WalletCards size={18}/></div><p role="status">{advanceNotice}</p><fieldset className="advance-form" disabled={advanceModal==='view'}><label>Date<input type="date" value={advanceForm.date} onChange={e=>setAdvanceForm({...advanceForm,date:e.target.value})}/></label><label>Employee<select value={advanceForm.employeeId} onChange={e=>setAdvanceForm({...advanceForm,employeeId:e.target.value})}><option value="">Select employee</option>{activeStaff.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label><label>Advance amount<input type="number" min="0" value={advanceForm.amount} onChange={e=>setAdvanceForm({...advanceForm,amount:Number(e.target.value)})}/></label><label>Payment mode<select value={advanceForm.mode} onChange={e=>setAdvanceForm({...advanceForm,mode:e.target.value as 'Cash'|'UPI'|'Bank'})}><option>Cash</option><option>UPI</option><option>Bank</option></select></label><label className="wide">Remarks<input value={advanceForm.remarks} onChange={e=>setAdvanceForm({...advanceForm,remarks:e.target.value})} placeholder="Optional"/></label></fieldset>
          {advanceModal==='view'&&viewingAdvInfo&&(
            <div style={{margin:'12px 0'}}>
              <div style={{display:'flex',gap:12,flexWrap:'wrap',padding:'8px 12px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8,marginBottom:10,fontSize:13}}>
                <span>Advance Paid: <strong>{money(advanceForm.amount)}</strong></span>
                <span>Recovered: <strong style={{color:'#047857'}}>{money(viewingAdvInfo.recovered)}</strong></span>
                <span>Pending Balance: <strong style={{color:'#b45309'}}>{money(viewingAdvInfo.pending)}</strong></span>
              </div>
              <strong style={{display:'block',fontSize:12,marginBottom:6,color:'#334155'}}>Recovery History</strong>
              {viewingAdvInfo.records.length>0?(
                <table className="data-table" style={{width:'100%'}}>
                  <thead><tr><th>SLIP NO.</th><th>PAID DATE</th><th>SALARY PERIOD</th><th style={{textAlign:'right'}}>RECOVERED AMOUNT</th></tr></thead>
                  <tbody>{viewingAdvInfo.records.map((r,i)=><tr key={i}><td><strong>{r.slipId}</strong></td><td>{displayDate(r.paidDate)}</td><td>{r.period}</td><td style={{textAlign:'right'}}><strong>{money(r.amount)}</strong></td></tr>)}</tbody>
                </table>
              ):<p style={{fontSize:12,color:'#64748b',margin:0}}>No salary recoveries recorded for this advance yet.</p>}
            </div>
          )}
          {advanceModal!=='view'&&<button className="primary" onClick={addAdvance}><Save size={16}/> {advanceModal==='edit'?'Save changes':'Add advance'}</button>}<button className="outline" onClick={()=>setAdvanceModal(null)}>Close</button></article></div>,document.body)}
      </section>;
    })()}

    {wageTab==='salary'&&<StaffWorkPaySummary mode="salary" employees={unitFilteredEmployees} workEntries={workEntries} workTypes={workTypes} advances={advances} salaryHistory={salaryHistory} attendance={attendance} overtimeEntries={overtimeEntries} company={company} unitLabel={multiUnit&&garmentUnitFilter!=='All'&&garmentUnitFilter!=='__unassigned__'?garmentUnitFilter:(multiUnit&&employeeId?employees.find(e=>e.id===employeeId)?.unit:undefined)} employeeId={employeeId} from={from} to={to} onPaySalary={id=>{setEmployeeId(id);openPayModal();}} onViewSlip={slip=>setViewHistory(slip)} onPrintBreakdown={(id,withRate)=>{setEmployeeId(id);setBreakdownShowRate(withRate);setShowWorkBreakdownPrint(true);}} onSendSms={openExternalSalarySms} />}

    {wageTab==='salary'&&salarySubTab==='individual'&&<>

      {salaryType==='Fixed Monthly'&&(

        <div style={{background:'#f0fdf4',color:'#166534',padding:'12px 16px',borderRadius:'8px',marginBottom:'16px',fontSize:'0.92rem',display:'flex',alignItems:'center',justifyContent:'space-between',border:'1px solid #bbf7d0',flexWrap:'wrap',gap:'8px'}}>

          <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

            <Calculator size={18}/>

            <span>

              <strong>Fixed Monthly Salary ({money(fixedMonthlySalary)}/mo):</strong>{' '}

              {leaveDeductionMode==='Auto'

                ?`Auto-detected ${leaveDays} days absent from Attendance. Deducting ${money(autoLeaveDeduction)} (${leaveDays} days × ${money(Math.round(fixedMonthlySalary/30))}/day).`

                :leaveDeductionMode==='Manual'

                  ?`Manual Deduction: Deducting ${money(manualDeduction)} for ${leaveDays} days absent.`

                  :`Paying Full Salary (${money(fixedMonthlySalary)}) with 0 leave deduction.`}

            </span>

          </div>

          <span style={{fontWeight:600,background:'#ffffff',padding:'4px 12px',borderRadius:'6px',border:'1px solid #bbf7d0',color:'#15803d'}}>

            Work Amount: {money(totalWork)}

          </span>

        </div>

      )}

      <Stats className="salary-tab-metrics" values={[[ 'Total Work Amount',money(totalWork),`${salaryType==='Fixed Monthly'?(leaveDeductionAmount>0?`${money(fixedMonthlySalary)} base - ${money(leaveDeductionAmount)} leave`:`${money(fixedMonthlySalary)} monthly base`):`${workRows.length} daily entries`}${otAmountTotal>0?` + ${otHoursTotal} OT hrs (${money(otAmountTotal)})`:''}`],[ 'Pending Advance',money(pendingAdvance),`${money(openingAdvance)} opening + ${money(advanceDuring)}`],[ 'Net Salary Payable',money(netPayable),`${money(safeRecover)} recovery + ${money(roundOffAdjustment)} round off`],[ 'Closing Advance',money(closingAdvance),'after manual recovery' ]]}/>

      {recover!==safeRecover&&<div className="salary-warning"><AlertTriangle size={16}/> Recover amount is limited to the lower of total work amount and pending advance: {money(maxRecover)}.</div>}

      {salarySaved&&<div className="salary-success"><CheckCircle2 size={16}/> Salary for {employee.name} recorded for {from} to {to}. {money(netPayable)} paid & slip added to Salary History.</div>}

      {showWorkBreakdown&&<div className="salary-breakdown">

        <article className="card jobs module-table"><div className="cardhead"><div><h2>Salary work breakdown</h2><p>{employee.name} • {from} to {to} • {workRows.length} daily entries{otHoursTotal>0?` • ${otHoursTotal} OT hrs`:''}</p></div><div className="salary-panel-actions"><label className="print-option"><input type="checkbox" checked={breakdownShowRate} onChange={e=>setBreakdownShowRate(e.target.checked)}/> Rate</label><button className="print-btn no-print" onClick={()=>setShowWorkBreakdownPrint(true)}><Printer size={16}/> Print breakdown</button></div></div><table><thead><tr><th>DATE</th><th>WORK TYPE</th><th>QUANTITY</th><th>RATE</th><th>AMOUNT</th></tr></thead><tbody>{pagedBreakdownRows.map(w=><tr key={`${w.id}-${w.date}`}><td>{w.date}</td><td><strong>{workTypeCode(w.workType)} - {w.workType.name}</strong></td><td>{w.quantity}</td><td>{money(w.workType.rate)}</td><td><strong>{money(w.amount)}</strong></td></tr>)}{periodOvertime.map(ot=><tr key={ot.id}><td>{ot.date}</td><td><strong>Overtime (OT)</strong></td><td>{ot.hours} hrs</td><td>{money(ot.hourlyRate)}/hr</td><td><strong>{money(ot.amount)}</strong></td></tr>)}{!workRows.length&&!periodOvertime.length&&<tr><td colSpan={5}>No work entries found for this employee and period.</td></tr>}{(workRows.length>0||periodOvertime.length>0)&&<tr className="total-row"><td colSpan={4}><strong>Total work amount</strong></td><td><strong>{money(totalWork)}</strong></td></tr>}</tbody></table><div className="table-footer paginated-footer"><span>Showing {workRows.length?((safeBreakdownPage-1)*breakdownPageSize)+1:0}-{Math.min(safeBreakdownPage*breakdownPageSize,workRows.length)} of {workRows.length} work entries</span><div className="pager"><label>Rows<select value={breakdownPageSize} onChange={e=>{setBreakdownPageSize(Number(e.target.value));setBreakdownPage(1)}}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label><button className="outline" disabled={safeBreakdownPage===1} onClick={()=>setBreakdownPage(p=>Math.max(1,p-1))}>Prev</button><span>Page {safeBreakdownPage} / {breakdownPageCount}</span><button className="outline" disabled={safeBreakdownPage===breakdownPageCount} onClick={()=>setBreakdownPage(p=>Math.min(breakdownPageCount,p+1))}>Next</button></div></div></article>

      </div>}

      {showSalaryPayment && (

        <div className="salary-grid">

          <article className="card salary-panel print-surface"><div className="cardhead"><div><h2>Salary payment screen</h2><p>Owner controls advance recovery before payment.</p></div><div className="salary-panel-actions"><button className="print-btn no-print" onClick={paySalary}><ReceiptText size={16}/> Pay & record</button><button className="print-btn no-print" onClick={()=>setShowSalaryPrint(true)}><Printer size={16}/> Print slip</button></div></div>{salaryDoc}</article>

        </div>

      )}</>}

    {wageTab==='history'&&<><Stats values={[[ 'Payments',String(salaryHistoryRows.length),employeeId ? 'for selected employee' : 'all employees'],[ 'Total Gross',money(filteredSalaryHistory.reduce((a,b)=>a+(b.gross||0),0)),'total work amount'],[ 'Total Net Paid',money(filteredSalaryHistory.reduce((a,b)=>a+(b.netPayable||0),0)),'after recovery'],[ 'Last Paid',filteredSalaryHistory[0]?.paidDate||'-','most recent' ]]}/><Table paged={true} title="Salary history" copy="Each payment snapshots its slip values and can be reprinted" headers={['SAL ID','EMPLOYEE','PAID DATE','PERIOD','SALARY TYPE','WORK DAYS','PIECES','GROSS','RECOVERED','NET PAYABLE','MODE']} rows={salaryHistoryRows} actions={r=>{const pay=salaryHistory.find(x=>x.id===r[0]);return pay?<div className="dropdown-action-cell"><button type="button" className="outline mini-action dropdown-trigger" onClick={e=>{e.stopPropagation();const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();const pos={top:rect.bottom+4,left:Math.max(8,rect.right-160)};setHistoryDropdownPos(openHistoryAction===pay.id?null:pos);setOpenHistoryAction(openHistoryAction===pay.id?null:pay.id)}}>Actions <span className="dropdown-arrow"/></button>{openHistoryAction===pay.id&&historyDropdownPos&&<div className="dropdown-menu" style={{top:historyDropdownPos.top,left:historyDropdownPos.left}}><button type="button" className="dropdown-item" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setViewHistory(pay)}}><Printer size={14}/> Print Slip</button><button type="button" className="dropdown-item" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setViewHistoryBreakdown(pay)}}><ClipboardList size={14}/> Work Breakdown</button>{pay.proofFile&&<button type="button" className="dropdown-item" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setSalaryPreviewProof({name:pay.proofFileName||`${pay.id}-proof`,dataUrl:pay.proofFile!});}}><Eye size={14}/> View Proof</button>}<button type="button" className="dropdown-item" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);openExternalSalarySms(pay.employeeId,pay)}}><MessageSquare size={14}/> Send SMS</button><button type="button" className="dropdown-item danger" onClick={()=>{setOpenHistoryAction(null);setHistoryDropdownPos(null);setDeleteTarget(pay);setMasterAuth({username:'',password:''});setMasterError('')}}><Trash2 size={14}/> Delete</button></div>}</div>:null}}/></>}

    {wageTab==='masters'&&<>

      <div className="segmented-pill-tabs wage-master-subtabs">

        <button type="button" className={masterSubTab==='garment-types'?'active':''} onClick={()=>setMasterSubTab('garment-types')}><Tag size={16}/><span>Garment Types</span></button>

        <button

          type="button"

          className={`${masterSubTab==='work-type'?'active':''}`}

          onClick={()=>setMasterSubTab('work-type')}

        >

          <Settings size={16}/>

          <span>Work Types</span>

          

        </button>

        <button

          type="button"

          className={`${masterSubTab==='rate-history'?'active':''}`}

          onClick={()=>setMasterSubTab('rate-history')}

        >

          <ReceiptText size={16}/>

          <span>Rate History</span>

          

        </button>

        <button

          type="button"

          className={`${masterSubTab==='garment-price'?'active':''}`}

          onClick={()=>setMasterSubTab('garment-price')}

        >

          <Tag size={16}/>

          <span>Garment Prices</span>

          

        </button>

        <button type="button" className={masterSubTab==='fabric-consumption'?'active':''} onClick={()=>setMasterSubTab('fabric-consumption')}><Tag size={16}/><span>Fabric Usage</span></button>
        <button type="button" className={masterSubTab==='bom'?'active':''} onClick={()=>setMasterSubTab('bom')}><span>Material BOM</span></button>
      </div>



      <div className="wage-masters-body">
      {masterSubTab==='bom'&&<BomMaster/>}
      {masterSubTab==='fabric-consumption'&&<FabricConsumptionMaster/>}

      {masterSubTab==='garment-types'&&<GarmentTypesMaster/>}

      {masterSubTab==='work-type'&&(<>

        <article className="card salary-panel module-table work-type-master-panel">

          <div className="filterbar work-type-list-filter">
            <label>Search work type<input list="work-type-search-options" placeholder="Type or select work type" autoComplete="off" value={workTypeSearch} onChange={event=>{setWorkTypeSearch(event.target.value);setWorkTypePage(1)}}/><datalist id="work-type-search-options">{workTypes.filter(row=>!workTypeStatus||row.status===workTypeStatus).map(row=><option key={row.id} value={row.name}>{workTypeCode(row)} · {row.unit}</option>)}</datalist></label>
            <label>Status<select value={workTypeStatus} onChange={event=>{setWorkTypeStatus(event.target.value);setWorkTypePage(1)}}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select></label>
            <button type="button" className="outline" onClick={()=>{setWorkTypeSearch('');setWorkTypeStatus('');setWorkTypePage(1)}}>Clear Filters</button>
            <button type="button" className="outline" onClick={()=>exportWorkTypesToExcel(filteredWorkTypes)}><Download size={16}/> Download</button>
            <button type="button" className="outline" onClick={openImportWorkModal}><Upload size={16}/> Import (AI / Excel)</button>
            <button type="button" className="primary work-type-add-shortcut" onClick={()=>{setNewWorkTypes([emptyWorkType()]);setWorkTypeAddError('');setShowAddWorkType(true)}}><Plus size={18}/> Add Work Type</button>
          </div>

          <div className="master-editor">

            <div className="master-row master-head">

              <span>Work type</span>

              <span>Code</span>

              <span>Rate</span>

              <span>Unit</span>

              <span>Status</span>

              <span>Actions</span>

            </div>

            {pagedWorkTypes.map(renderWorkTypeRow)}
            {!pagedWorkTypes.length&&<p className="work-type-empty">No work types match your filters.</p>}


          </div>

          <div className="table-footer paginated-footer" style={{marginTop:'14px'}}>

            <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

              <span>Rows per page:</span>

              <select

                value={workTypePageSize}

                onChange={e=>{

                  setWorkTypePageSize(Number(e.target.value));

                  setWorkTypePage(1);

                }}

                style={{padding:'4px 8px',borderRadius:'4px',border:'1px solid #dfe5e2'}}

              >

                <option value={5}>5</option>

                <option value={10}>10</option>

                <option value={20}>20</option>

                <option value={50}>50</option>

              </select>

              <span>

                Showing {filteredWorkTypes.length===0?0:(safeWorkTypePage-1)*workTypePageSize+1} - {Math.min(safeWorkTypePage*workTypePageSize,filteredWorkTypes.length)} of {filteredWorkTypes.length} work types

              </span>

            </div>

            <div className="pager" style={{display:'flex',alignItems:'center',gap:'6px'}}>

              <button

                className="outline"

                disabled={safeWorkTypePage<=1}

                onClick={()=>setWorkTypePage(p=>Math.max(1,p-1))}

              >

                Prev

              </button>

              <span style={{fontSize:'12px',fontWeight:600,padding:'0 6px'}}>

                Page {safeWorkTypePage} / {workTypePageCount}

              </span>

              <button

                className="outline"

                disabled={safeWorkTypePage>=workTypePageCount}

                onClick={()=>setWorkTypePage(p=>Math.min(workTypePageCount,p+1))}

              >

                Next

              </button>

            </div>

          </div>

        </article>
        {showAddWorkType&&createPortal(<div className="stock-modal-overlay bom-modal-overlay"><section className="card measurement-form bom-template-modal work-type-batch-modal" role="dialog" aria-modal="true" aria-labelledby="add-work-type-title" onClick={event=>event.stopPropagation()}><div className="form-title"><h3 id="add-work-type-title">Add Work Type</h3><button type="button" className="bom-modal-close" aria-label="Close work type form" onClick={()=>setShowAddWorkType(false)}><X size={20}/></button></div>
          <form className="garment-type-popup-form" onSubmit={event=>{event.preventDefault();addWorkType()}}><div className="work-type-batch-body">
          {newWorkTypes.map((row,index)=><div className="work-type-batch-row" key={row.key}>
            <label>Work type<input autoFocus={index===0} required maxLength={100} placeholder="Collar stitching" value={row.name} onChange={event=>updateNewWorkType(row.key,{name:event.target.value})}/></label>
            <label>Code<input placeholder="Auto" value={row.code} onChange={event=>updateNewWorkType(row.key,{code:event.target.value})}/></label>
            <label>Rate<input type="number" min="0" step="any" placeholder="0" value={row.rate||''} onChange={event=>updateNewWorkType(row.key,{rate:Number(event.target.value)||0})}/></label>
            <label>Unit<input required placeholder="piece" value={row.unit} onChange={event=>updateNewWorkType(row.key,{unit:event.target.value})}/></label>
            <label>Status<select value={row.status} onChange={event=>updateNewWorkType(row.key,{status:event.target.value as 'Active'|'Inactive'})}><option>Active</option><option>Inactive</option></select></label>
            <button type="button" className="work-type-remove-row" aria-label={`Remove row ${index+1}`} disabled={newWorkTypes.length===1} onClick={()=>setNewWorkTypes(rows=>rows.filter(item=>item.key!==row.key))}><Trash2 size={16}/></button>
          </div>)}
          <button type="button" className="outline work-type-add-row" onClick={()=>setNewWorkTypes(rows=>[...rows,emptyWorkType()])}><Plus size={16}/> Add Row</button>
          {workTypeAddError&&<p role="alert" className="stock-form-error">{workTypeAddError}</p>}
          </div><div className="form-actions"><button type="button" className="outline" onClick={()=>setShowAddWorkType(false)}>Cancel</button><button type="submit" className="primary"><Save size={16}/> {newWorkTypes.length===1?'Save Work Type':`Save ${newWorkTypes.length} Work Types`}</button></div></form>
        </section></div>,document.body)}
        {importWorkModal&&createPortal(<div className="stock-modal-overlay bom-modal-overlay"><section className="card measurement-form bom-template-modal" style={{maxWidth:860,width:'95vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Import Work Types from Image" onClick={e=>e.stopPropagation()}>
          <div className="form-title" style={{margin:0,padding:'16px 20px',background:'#dbeafe',borderBottom:'1px solid #93c5fd'}}><div><h3 style={{margin:0,color:'#1e3a8a'}}>Import Work Types (AI / Excel / CSV)</h3><p style={{margin:'3px 0 0',color:'#1e40af'}}>Upload Image, PDF, Excel (.xlsx/.xls), or CSV — review &amp; edit before saving.</p></div><button type="button" className="bom-modal-close" aria-label="Close import modal" onClick={()=>!importWorkModal.extracting&&setImportWorkModal(null)}><X size={20}/></button></div>
          <div style={{display:'grid',gap:14,padding:'16px 20px',maxHeight:'68vh',overflowY:'auto'}}>
            <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'flex-end'}}>
              <label style={{flex:'1 1 240px',display:'flex',flexDirection:'column',gap:6,margin:0,fontSize:12.5,fontWeight:600,color:'#334155'}}>Rate sheet (Image, PDF, Excel, CSV)<input type="file" accept="image/*,application/pdf,.pdf,.xlsx,.xls,.csv" style={{width:'100%',padding:'6px 8px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',boxSizing:'border-box'}} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(isSpreadsheetFile(file)){setImportWorkModal(m=>m?{...m,extracting:true,image:'',error:''}:m);try{const extracted=await parseWorkRatesFromSpreadsheet(file);const byName=new Map(workTypes.map(w=>[w.name.trim().toLowerCase(),w]));const items=extracted.map((item,idx)=>{const match=byName.get(item.name.trim().toLowerCase())||null;return {key:`${idx}-${Date.now()}`,selected:!match||importWorkModal.duplicateAction==='update',name:item.name,rate:item.rate,unit:item.unit==='Meter'?'meter':importWorkModal.defaultUnit,existing:match};});setImportWorkModal(m=>m?{...m,extracting:false,items,error:items.length?'':'No work items with numeric rates found in this file.'}:m);}catch(err){setImportWorkModal(m=>m?{...m,extracting:false,error:(err as Error).message}:m);}return;}try{const dataUrl=await readImageOrPdfToDataUrl(file);setImportWorkModal(m=>m?{...m,image:dataUrl,error:''}:m);}catch(err){setImportWorkModal(m=>m?{...m,error:(err as Error).message}:m);}}}/></label>
              <label style={{flex:'1 1 240px',display:'flex',flexDirection:'column',gap:6,margin:0,fontSize:12.5,fontWeight:600,color:'#334155'}}>Gemini API Key (saved locally)<input type="password" placeholder="AIza..." style={{width:'100%',padding:'8px 10px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff',boxSizing:'border-box'}} value={importWorkModal.apiKeyInput} onChange={e=>{const val=e.target.value;setStoredGeminiApiKey(val);setImportWorkModal(m=>m?{...m,apiKeyInput:val}:m);}}/></label>
              <button type="button" className="primary" style={{height:38,whiteSpace:'nowrap',margin:0}} disabled={!importWorkModal.image||importWorkModal.extracting} onClick={async()=>{
                setImportWorkModal(m=>m?{...m,extracting:true,error:''}:m);
                try{
                  const extracted=await extractWorkRatesFromImage(importWorkModal.image,importWorkModal.apiKeyInput);
                  const byName=new Map(workTypes.map(w=>[w.name.trim().toLowerCase(),w]));
                  const items=extracted.map((item,idx)=>{
                    const match=byName.get(item.name.trim().toLowerCase())||null;
                    return {key:`${idx}-${Date.now()}`,selected:!match||importWorkModal.duplicateAction==='update',name:item.name,rate:item.rate,unit:importWorkModal.defaultUnit,existing:match};
                  });
                  setImportWorkModal(m=>m?{...m,extracting:false,items,error:items.length?'':'No work items with numeric rates found in this image.'}:m);
                }catch(err){
                  setImportWorkModal(m=>m?{...m,extracting:false,error:(err as Error).message}:m);
                }
              }}>{importWorkModal.extracting?'Extracting...':'Extract Rates with AI'}</button>
            </div>
            {importWorkModal.image&&<div style={{display:'flex',gap:14,alignItems:'flex-end',flexWrap:'wrap',padding:'10px 12px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8}}>
              {importWorkModal.image.startsWith('data:application/pdf')?<span style={{padding:'10px 14px',background:'#dbeafe',color:'#1e3a8a',borderRadius:6,fontSize:12.5,fontWeight:700}}>PDF ready for AI extraction</span>:<img src={importWorkModal.image} alt="Rate sheet preview" style={{maxHeight:90,maxWidth:160,borderRadius:6,border:'1px solid #cbd5e1',objectFit:'contain',background:'#fff'}}/>}
              <label style={{display:'flex',flexDirection:'column',gap:6,margin:0,fontSize:12.5,fontWeight:600,color:'#334155',minWidth:140}}>Default Unit<input style={{padding:'7px 10px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff'}} value={importWorkModal.defaultUnit} onChange={e=>{const u=e.target.value;setImportWorkModal(m=>m?{...m,defaultUnit:u,items:m.items.map(r=>({...r,unit:u}))}:m);}}/></label>
              <label style={{display:'flex',flexDirection:'column',gap:6,margin:0,fontSize:12.5,fontWeight:600,color:'#334155',minWidth:160}}>If name exists<select style={{padding:'7px 10px',border:'1px solid #cbd5e1',borderRadius:8,background:'#fff'}} value={importWorkModal.duplicateAction} onChange={e=>setImportWorkModal(m=>m?{...m,duplicateAction:e.target.value as 'skip'|'update'}:m)}><option value="skip">Skip existing</option><option value="update">Update rate</option></select></label>
            </div>}
            {importWorkModal.error&&<p role="alert" className="stock-form-error" style={{margin:0}}>{importWorkModal.error}</p>}
            {importWorkModal.items.length>0&&<div style={{maxHeight:'40vh',overflowY:'auto',border:'1px solid #e2e8f0',borderRadius:8}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
                <thead><tr style={{background:'#f8fafc'}}><th style={{padding:6,width:32}}><input type="checkbox" checked={importWorkModal.items.every(r=>r.selected)} onChange={e=>{const checked=e.target.checked;setImportWorkModal(m=>m?{...m,items:m.items.map(r=>({...r,selected:checked}))}:m);}}/></th><th style={{padding:6,textAlign:'left'}}>Work type</th><th style={{padding:6,width:100,textAlign:'left'}}>Rate</th><th style={{padding:6,width:95,textAlign:'left'}}>Unit</th><th style={{padding:6,width:120,textAlign:'left'}}>Status</th><th style={{padding:6,width:60}}></th></tr></thead>
                <tbody>
                  {importWorkModal.items.map(row=><tr key={row.key} style={{borderTop:'1px solid #f1f5f9'}}>
                    <td style={{padding:6,textAlign:'center'}}><input type="checkbox" checked={row.selected} onChange={e=>setImportWorkModal(m=>m?{...m,items:m.items.map(r=>r.key===row.key?{...r,selected:e.target.checked}:r)}:m)}/></td>
                    <td style={{padding:4}}><input style={{width:'100%',boxSizing:'border-box'}} value={row.name} onChange={e=>setImportWorkModal(m=>m?{...m,items:m.items.map(r=>r.key===row.key?{...r,name:e.target.value}:r)}:m)}/></td>
                    <td style={{padding:4}}><input style={{width:'100%',boxSizing:'border-box'}} type="number" min="0" step="0.01" value={row.rate} onChange={e=>setImportWorkModal(m=>m?{...m,items:m.items.map(r=>r.key===row.key?{...r,rate:Number(e.target.value)||0}:r)}:m)}/></td>
                    <td style={{padding:4}}><input style={{width:'100%',boxSizing:'border-box'}} value={row.unit} onChange={e=>setImportWorkModal(m=>m?{...m,items:m.items.map(r=>r.key===row.key?{...r,unit:e.target.value}:r)}:m)}/></td>
                    <td style={{padding:6,fontSize:12}}>{row.existing?<span style={{color:'#b45309',fontWeight:600}}>Exists ({money(row.existing.rate)})</span>:<span style={{color:'#15803d',fontWeight:600}}>New</span>}</td>
                    <td style={{padding:4}}><button type="button" className="outline mini-action danger" onClick={()=>setImportWorkModal(m=>m?{...m,items:m.items.filter(r=>r.key!==row.key)}:m)}><Trash2 size={14}/></button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          </div>
          <div className="form-actions" style={{padding:'12px 20px',margin:0,borderTop:'1px solid #e2e8f0',justifyContent:'space-between'}}>
            <button type="button" className="outline" onClick={()=>setImportWorkModal(m=>m?{...m,items:[...m.items,{key:`manual-${Date.now()}`,selected:true,name:'',rate:0,unit:m.defaultUnit,existing:null}]}:m)}><Plus size={14}/> Add Row</button>
            <div style={{display:'flex',gap:8}}>
              <button type="button" className="outline" onClick={()=>setImportWorkModal(null)}>Cancel</button>
              <button type="button" className="primary" disabled={!importWorkModal.items.some(r=>r.selected&&r.name.trim())} onClick={handleImportWorkSave}><Save size={15}/> Import {importWorkModal.items.filter(r=>r.selected&&r.name.trim()).length} Work Types</button>
            </div>
          </div>
        </section></div>,document.body)}
        </>

      )}



      {masterSubTab==='rate-history'&&(

        <Table

          paged={true}

          title="Work type rate history"

          copy="Rate, unit, status and code changes kept across sessions"

          headers={['DATE / TIME','WORK TYPE','CHANGE','OLD RATE','NEW RATE','STATUS']}

          rows={workTypeHistory.length?workTypeHistory:[[ '-','No changes yet','Update a work type to capture history','-','-','-' ]]}

        />

      )}



      {masterSubTab==='garment-price'&&(
        <article className="card salary-panel module-table garment-price-panel">
          {garmentPriceSuccess && (
            <div className="salary-success" style={{margin:'0 0 12px 0'}}>
              <CheckCircle2 size={16}/> {garmentPriceSuccess}
            </div>
          )}

          {/* First Row: Filters */}
          <div className="garment-price-filter-bar">
            <div className="garment-price-search">
              <Search size={14} color="#28578e"/>
              <input
                type="text"
                placeholder="Search garment, size, quality..."
                value={garmentPriceSearch}
                onChange={e=>{setGarmentPriceSearch(e.target.value);setGarmentPricePage(1);}}
              />
            </div>
            <label className="price-filter">
              Garment
              <select
                value={garmentPriceFilterGarment}
                onChange={e=>{setGarmentPriceFilterGarment(e.target.value);setGarmentPricePage(1);}}
              >
                <option value="All">All Garments</option>
                {Array.from(new Set(garmentPrices.map(p=>p.garmentType))).sort().map(g=><option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label className="price-filter">
              Quality
              <select
                value={garmentPriceFilterQuality}
                onChange={e=>{setGarmentPriceFilterQuality(e.target.value);setGarmentPricePage(1);}}
              >
                <option value="All">All Qualities</option>
                {Array.from(new Set(garmentPrices.map(p=>p.quality))).sort().map(q=><option key={q} value={q}>{q}</option>)}
              </select>
            </label>
            <label className="price-filter">
              Gender
              <select value={priceGender} onChange={e=>{setPriceGender(e.target.value);setGarmentPricePage(1);}}>
                <option value="All">All Genders</option>
                <option>Boys</option>
                <option>Girls</option>
                <option>Common</option>
              </select>
            </label>
            <label className="price-filter">
              Size
              <select value={priceSize} onChange={e=>{setPriceSize(e.target.value);setGarmentPricePage(1);}}>
                <option value="All">All Sizes</option>
                {Array.from(new Set(garmentPrices.filter(p=>garmentPriceFilterGarment==='All'||p.garmentType===garmentPriceFilterGarment).map(p=>p.size))).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(size=><option key={size}>{size}</option>)}
              </select>
            </label>
            {(garmentPriceSearch || garmentPriceFilterGarment!=='All' || garmentPriceFilterQuality!=='All'||priceGender!=='All'||priceSize!=='All') && (
              <button
                type="button"
                className="outline mini-action"
                onClick={()=>{setPriceGender('All');setPriceSize('All');setGarmentPriceSearch('');setGarmentPriceFilterGarment('All');setGarmentPriceFilterQuality('All');setGarmentPricePage(1);}}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="outline mini-action garment-price-presets-btn"
              onClick={()=>{
                setMasterConfirm({
                  title: 'Load Standard Price Presets?',
                  message: 'Reset/Load standard default garment prices? This will merge standard rates for Shirts, Pants, Skirts, etc.',
                  confirmLabel: 'Load Presets',
                  onConfirm: () => {
                    const existingMap = new Map(garmentPrices.map(p => [`${p.garmentType.toLowerCase()}__${p.size.toLowerCase()}__${p.quality.toLowerCase()}`, p]));
                    const merged = [...garmentPrices];
                    defaultGarmentPrices.forEach(def => {
                      const key = `${def.garmentType.toLowerCase()}__${def.size.toLowerCase()}__${def.quality.toLowerCase()}`;
                      if(!existingMap.has(key)){
                        merged.push(def);
                      }
                    });
                    setGarmentPrices(merged);
                    setGarmentPriceSuccess('Loaded standard garment price presets.');
                    setTimeout(()=>setGarmentPriceSuccess(''),3500);
                  }
                });
              }}
            >
              <RotateCcw size={13}/> Load Presets
            </button>
          </div>

          {/* Summary Boxes */}
          <div className="garment-price-summary-grid">
            <div className="garment-price-stat is-total">
              <span>TOTAL RATES</span>
              <strong>{garmentPrices.length}</strong>
            </div>
            <div className="garment-price-stat is-types">
              <span>GARMENT TYPES</span>
              <strong>{new Set(garmentPrices.map(p => p.garmentType)).size}</strong>
            </div>
            <div className="garment-price-stat is-sizes">
              <span>SIZES</span>
              <strong>{new Set(garmentPrices.map(p => p.size)).size}</strong>
            </div>
            <div className="garment-price-stat is-qualities">
              <span>QUALITIES</span>
              <strong>{new Set(garmentPrices.map(p => p.quality)).size}</strong>
            </div>
          </div>



          {/* Add New Price Form Card */}

          <div style={{background:'#f0fdf4',border:'1.5px dashed #86efac',borderRadius:8,padding:'12px 14px',marginBottom:16}}>

            <strong style={{display:'block',fontSize:13,color:'#166534',marginBottom:8}}>

              + Add Garment Price Entry

            </strong>

            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))',gap:10,alignItems:'end'}}><label style={{fontSize:11,fontWeight:700,color:'#166534'}}>Gender:<select value={newGarmentPrice.gender||'Common'} onChange={e=>setNewGarmentPrice({...newGarmentPrice,gender:e.target.value})} style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12,background:'#fff'}}><option>Boys</option><option>Girls</option><option>Common</option></select></label>

              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Quality:

                <input

                  list="quality-presets"

                  placeholder="e.g. Standard"

                  value={newGarmentPrice.quality}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,quality:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="quality-presets">

                  <option value="Standard"/>

                  <option value="Premium"/>

                  <option value="Super Fine"/>

                  <option value="Cotton"/>

                  <option value="Poly Cotton"/>

                  <option value="Matty"/>

                  <option value="Polyester"/>

                </datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Garment Type:

                <input

                  list="garment-presets"

                  placeholder="e.g. Shirt"

                  value={newGarmentPrice.garmentType}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,garmentType:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="garment-presets">{catalog.names.map(name=><option key={name} value={name}/>)}</datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Size:

                <input

                  list="size-presets"

                  placeholder="e.g. 32"

                  value={newGarmentPrice.size}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,size:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

                <datalist id="size-presets">{(catalog.records.find(row=>row.name===newGarmentPrice.garmentType)?.sizes||[]).map(size=><option key={size} value={size}/>)}

                  <option value="20"/><option value="22"/><option value="24"/><option value="26"/>

                  <option value="28"/><option value="30"/><option value="32"/><option value="34"/>

                  <option value="36"/><option value="38"/><option value="40"/><option value="42"/>

                  <option value="S"/><option value="M"/><option value="L"/><option value="XL"/><option value="XXL"/>

                </datalist>

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Price / Rate (₹):

                <input

                  type="number"

                  min="0"

                  placeholder="280"

                  value={newGarmentPrice.price || ''}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,price:Math.max(0,parseFloat(e.target.value)||0)})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12,fontWeight:700}}

                />

              </label>



              <label style={{fontSize:11,fontWeight:700,color:'#166534'}}>

                Remarks:

                <input

                  placeholder="Optional notes"

                  value={newGarmentPrice.remarks}

                  onChange={e=>setNewGarmentPrice({...newGarmentPrice,remarks:e.target.value})}

                  style={{display:'block',width:'100%',marginTop:4,padding:'6px 8px',border:'1px solid #86efac',borderRadius:6,fontSize:12}}

                />

              </label>



              <button

                type="button"

                className="primary"

                style={{height:34,padding:'0 14px',fontSize:12,whiteSpace:'nowrap',display:'flex',alignItems:'center',gap:6,justifyContent:'center'}}

                disabled={!newGarmentPrice.garmentType.trim() || !newGarmentPrice.size.trim() || newGarmentPrice.price <= 0}

                onClick={handleAddGarmentPrice}

              >

                <Plus size={15}/> Add Price

              </button>

            </div>

          </div>



          {/* Table */}

          <table style={{width:'100%'}}>

            <thead>

              <tr>

                <th>GARMENT TYPE</th>

                <th>GENDER</th><th>SIZE</th>

                <th>QUALITY</th>

                <th>PRICE / RATE (₹)</th>

                <th>REMARKS</th><th>STATUS</th>

                <th style={{width:130,textAlign:'center'}}>ACTIONS</th>

              </tr>

            </thead>

            <tbody>

              {pagedGarmentPrices.map(item => {

                const isEditing = editingPriceId === item.id;

                if(isEditing && editGarmentPriceDraft){

                  return (

                    <tr key={item.id} style={{background:'#eff6ff'}}>

                      <td>

                        <input

                          value={editGarmentPriceDraft.garmentType}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,garmentType:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td><select value={editGarmentPriceDraft.gender||'Common'} onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,gender:e.target.value})}><option>Boys</option><option>Girls</option><option>Common</option></select></td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.size}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,size:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:70}}

                        />

                      </td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.quality}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,quality:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td>

                        <input

                          type="number"

                          min="0"

                          value={editGarmentPriceDraft.price}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,price:Math.max(0,parseFloat(e.target.value)||0)})}

                          style={{padding:'4px 6px',fontSize:12,fontWeight:700,width:90}}

                        />

                      </td>

                      <td>

                        <input

                          value={editGarmentPriceDraft.remarks || ''}

                          onChange={e=>setEditGarmentPriceDraft({...editGarmentPriceDraft,remarks:e.target.value})}

                          style={{padding:'4px 6px',fontSize:12,width:'100%'}}

                        />

                      </td>

                      <td>{editGarmentPriceDraft.status||'Active'}</td><td style={{textAlign:'center'}}>

                        <div style={{display:'flex',gap:4,justifyContent:'center'}}>

                          <button

                            type="button"

                            className="save-btn"

                            style={{padding:'4px 8px',fontSize:11}}

                            onClick={handleSaveEditGarmentPrice}

                          >

                            <Save size={12}/> Save

                          </button>

                          <button

                            type="button"

                            className="outline mini-action"

                            style={{padding:'4px 8px',fontSize:11}}

                            onClick={()=>{setEditingPriceId(null);setEditGarmentPriceDraft(null);}}

                          >

                            Cancel

                          </button>

                        </div>

                      </td>

                    </tr>

                  );

                }



                return (

                  <tr key={item.id}>

                    <td><strong style={{color:'#007c68'}}>{item.garmentType}</strong></td>

                    <td>{item.gender||'Common'}</td><td><span style={{fontWeight:700,background:'#e0f2fe',color:'#0369a1',padding:'2px 8px',borderRadius:4,fontSize:12}}>{item.size}</span></td>

                    <td><span style={{fontSize:12,color:'#334155'}}>{item.quality || 'Standard'}</span></td>

                    <td><strong style={{color:'#047857',fontSize:13}}>{money(item.price)}</strong></td>

                    <td style={{fontSize:12,color:'#64748b'}}>{item.remarks || '-'}</td>

                    <td><span className={'status '+(item.status==='Inactive'?'inactive':'completed')}>{item.status||'Active'}</span></td><td style={{textAlign:'center'}} onClick={e=>e.stopPropagation()}>

                      <div className="dropdown-action-cell" style={{display:'inline-block'}}>

                        <button

                          type="button"

                          className="outline mini-action dropdown-trigger"

                          onClick={e=>{

                            e.stopPropagation();

                            const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();

                            const pos={top:rect.bottom+4,left:Math.max(8,rect.right-140)};

                            setPriceDropdownPos(openPriceAction===item.id?null:pos);

                            setOpenPriceAction(openPriceAction===item.id?null:item.id);

                          }}

                        >

                          Actions <span className="dropdown-arrow"/>

                        </button>

                        {openPriceAction===item.id&&priceDropdownPos&&(

                          <div className="dropdown-menu" style={{top:priceDropdownPos.top,left:priceDropdownPos.left}}>

                            <button

                              type="button"

                              className="dropdown-item"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                setViewPrice(item);

                              }}

                            >

                              <Eye size={14}/> View

                            </button>

                            <button

                              type="button"

                              className="dropdown-item"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                setEditingPriceId(item.id);

                                setEditGarmentPriceDraft({...item});

                              }}

                            >

                              <Pencil size={14}/> Edit

                            </button>

                            <button type="button" className="dropdown-item" onClick={()=>{setGarmentPrices(current=>current.map(row=>row.id===item.id?{...row,status:row.status==='Inactive'?'Active':'Inactive'}:row));setOpenPriceAction(null);setPriceDropdownPos(null);}}>{item.status==='Inactive'?'Activate':'Mark Inactive'}</button>

                            <button

                              type="button"

                              className="dropdown-item danger"

                              onClick={()=>{

                                setOpenPriceAction(null);

                                setPriceDropdownPos(null);

                                handleDeleteGarmentPrice(item);

                              }}

                            >

                              <Trash2 size={14}/> Delete

                            </button>

                          </div>

                        )}

                      </div>

                    </td>

                  </tr>

                );

              })}

              {pagedGarmentPrices.length === 0 && (

                <tr>

                  <td colSpan={8} style={{textAlign:'center',padding:'24px 12px',color:'#64748b'}}>

                    No garment prices match your search or filter. Add a new garment price above or click "Load Presets".

                  </td>

                </tr>

              )}

            </tbody>

          </table>



          {/* Pagination */}

          <div className="table-footer paginated-footer" style={{marginTop:'14px'}}>

            <div style={{display:'flex',alignItems:'center',gap:'8px'}}>

              <span>Rows per page:</span>

              <select

                value={garmentPricePageSize}

                onChange={e=>{

                  setGarmentPricePageSize(Number(e.target.value));

                  setGarmentPricePage(1);

                }}

                style={{padding:'4px 8px',borderRadius:'4px',border:'1px solid #dfe5e2'}}

              >

                <option value={5}>5</option>

                <option value={10}>10</option>

                <option value={20}>20</option>

                <option value={50}>50</option>

              </select>

              <span>

                Showing {filteredGarmentPrices.length===0?0:(safeGarmentPricePage-1)*garmentPricePageSize+1} - {Math.min(safeGarmentPricePage*garmentPricePageSize,filteredGarmentPrices.length)} of {filteredGarmentPrices.length} garment prices

              </span>

            </div>

            <div className="pager" style={{display:'flex',alignItems:'center',gap:'6px'}}>

              <button

                type="button"

                className="outline"

                disabled={safeGarmentPricePage<=1}

                onClick={()=>setGarmentPricePage(p=>Math.max(1,p-1))}

              >

                Prev

              </button>

              <span style={{fontSize:'12px',fontWeight:600,padding:'0 6px'}}>

                Page {safeGarmentPricePage} / {garmentPricePageCount}

              </span>

              <button

                type="button"

                className="outline"

                disabled={safeGarmentPricePage>=garmentPricePageCount}

                onClick={()=>setGarmentPricePage(p=>Math.min(garmentPricePageCount,p+1))}

              >

                Next

              </button>

            </div>

          </div>

        </article>

      )}
      </div>

    </>}

    {allowReports&&wageTab==='reports'&&<div className="report-grid">

      {wageReports.map((report,index)=><Table key={report.title} paged={report.paged} title={report.title} copy={report.copy} headers={report.headers} rows={report.rows} action={<button type="button" className="print-btn no-print" onClick={()=>setPrintReportIndex(index)}><Printer size={16}/> Print</button>}/>)}

    </div>}

  {deleteTarget&&<div className="salary-modal-overlay" onClick={()=>setDeleteTarget(null)}><div className="salary-modal salary-delete-modal" onClick={e=>e.stopPropagation()}><h3><Trash2 size={18}/> Delete salary slip</h3><p>Deleting slip <strong>{deleteTarget.id}</strong> for <strong>{deleteTarget.from} to {deleteTarget.to}</strong> removes it permanently. Only the <strong>master</strong> user can delete salary slips.</p><div className="simple-form"><label>Username<input autoFocus value={masterAuth.username} onChange={e=>setMasterAuth({...masterAuth,username:e.target.value})} placeholder="master"/></label><label>Password<input type="password" value={masterAuth.password} onChange={e=>setMasterAuth({...masterAuth,password:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')confirmMasterDelete()}} placeholder="Password"/></label></div>{masterError&&<p className="startup-error">{masterError}</p>}<div className="salary-modal-actions"><button className="outline" onClick={()=>setDeleteTarget(null)}>Cancel</button><button className="danger-btn" disabled={masterBusy||!masterAuth.username||!masterAuth.password} onClick={confirmMasterDelete}><Trash2 size={14}/> {masterBusy?'Deleting...':'Verify & delete'}</button></div></div></div>}

  {payModalOpen&&employee&&createPortal(<div className="stock-modal-overlay bom-modal-overlay"><section className="card measurement-form bom-template-modal" style={{maxWidth:780,width:'95vw',padding:0,overflow:'hidden'}} role="dialog" aria-modal="true" aria-label="Pay Salary" onClick={e=>e.stopPropagation()}>
    <div className="form-title" style={{margin:0,padding:'16px 20px',background:'#bfdbfe',borderBottom:'1px solid #93c5fd'}}>
      <div>
        <h3 style={{margin:0,color:'#1e3a8a'}}>Pay Salary — {employee.name} ({employee.id})</h3>
        <p style={{margin:'3px 0 0',color:'#1e40af'}}>{salaryType} · Period {from} to {to} · {salaryType==='Piece Rate'?`${totalProduction} pcs completed`:`${workedDaysCount} ${workedDaysCount===1?'day':'days'} worked`}{otHoursTotal>0?` · ${otHoursTotal} OT hrs`:''}</p>
      </div>
      <button type="button" className="outline" onClick={cancelPayModal}>Close</button>
    </div>
    <div style={{padding:'16px 20px',maxHeight:'72vh',overflowY:'auto'}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:10,padding:'12px 14px',background:'#f8fafc',border:'1px solid #bfdbfe',borderRadius:10,marginBottom:16}}>
        <div><small style={{display:'block',fontSize:11,color:'#64748b'}}>{salaryType==='Fixed Monthly'?'Monthly Salary':'Gross Work Salary'}</small><strong style={{fontSize:14,color:'#1e3a8a'}}>{money(grossBeforeDeduction+otAmountTotal)}</strong></div>
        {salaryType==='Fixed Monthly'&&<div><small style={{display:'block',fontSize:11,color:'#64748b'}}>Leave / Absent Cut</small><strong style={{fontSize:14,color:leaveDeductionAmount>0?'#dc2626':'#64748b'}}>{leaveDeductionAmount>0?`-${money(leaveDeductionAmount)}`:money(0)}</strong></div>}
        <div><small style={{display:'block',fontSize:11,color:'#64748b'}}>Pending Advance</small><strong style={{fontSize:14,color:'#1e3a8a'}}>{money(pendingAdvance)}</strong></div>
        <div><small style={{display:'block',fontSize:11,color:'#64748b'}}>Advance Recovered</small><strong style={{fontSize:14,color:'#1e3a8a'}}>{money(safeRecover)}</strong></div>
        <div><small style={{display:'block',fontSize:11,color:'#64748b'}}>Round Off</small><strong style={{fontSize:14,color:'#1e3a8a'}}>{money(roundOffAdjustment)}</strong></div>
        <div><small style={{display:'block',fontSize:11,color:'#64748b'}}>Net Payable</small><strong style={{fontSize:14,color:'#047857'}}>{money(netPayable)}</strong></div>
      </div>
      <div className="form-grid">
        {salaryType==='Daily Wage'&&<div style={{display:'grid',gap:4,alignContent:'start'}}>
          <label>Worked / Attendance Days
            <div style={{display:'flex',alignItems:'center',gap:6}}>
              <input type="number" min="0" max="31" step="0.5" value={workedDaysCount} onChange={e=>setDailyWorkedDaysOverride(Math.max(0,Number(e.target.value)||0))}/>
              {dailyWorkedDaysOverride!==null&&<button type="button" className="outline mini-action" style={{whiteSpace:'nowrap'}} onClick={()=>setDailyWorkedDaysOverride(null)}>↺ Sync ({autoWorkedDaysCount}d)</button>}
            </div>
          </label>
          <small style={{display:'block',fontSize:11,lineHeight:1.3,color:dailyWorkedDaysOverride!==null?'#b45309':'#64748b'}}>
            {dailyWorkedDaysOverride!==null?`Overridden (Att: ${autoWorkedDaysCount}d) · ${workedDaysCount} × ${money(dailyWageRate)} = ${money(dailyWageRate*workedDaysCount)}`:`From Attendance: ${autoWorkedDaysCount}d · Edit directly to override`}
          </small>
        </div>}
        {salaryType==='Fixed Monthly'&&<>
          <label>Count By<select value={fixedCountMode} onChange={e=>{const next=e.target.value as 'absent'|'present';setFixedCountMode(next);if(next==='present'&&leaveDeductionMode==='None'){setLeaveDeductionMode('Auto');}}}><option value="absent">Absent Days</option><option value="present">Present Days</option></select></label>
          {fixedCountMode==='absent'?<label>Leave / Absent Days<input type="number" min="0" step="0.5" value={leaveDays} onChange={e=>setLeaveDays(Math.max(0,Number(e.target.value)||0))}/></label>:<label>Present Days (out of 30)<input type="number" min="0" max="31" step="0.5" value={Math.max(0,30-leaveDays)} onChange={e=>{const p=Math.max(0,Math.min(30,Number(e.target.value)||0));setLeaveDays(Math.max(0,30-p));setLeaveDeductionMode('Auto');}}/></label>}
          <label>Leave Deduction Option<select value={leaveDeductionMode} onChange={e=>{const next=e.target.value as LeaveDeductionMode;setLeaveDeductionMode(next);if(next==='Auto'){setLeaveDays((deductAbsent?attendanceAbsentOnly:0)+(deductLeave?attendanceLeaveOnly:0));}}}><option value="None">No Deduction (Full Pay)</option><option value="Auto">Automatic (Sal / 30 per day)</option><option value="Manual">Manual Deduction Entry</option></select></label>
          {leaveDeductionMode==='Auto'&&<div style={{gridColumn:'1 / -1',padding:'7px 12px',background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:'6px 14px',fontSize:12}}>
            <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:14}}>
              <label style={{display:'inline-flex',alignItems:'center',gap:6,margin:0,cursor:'pointer',fontWeight:600,color:'#1e3a8a',fontSize:12}}>
                <input type="checkbox" style={{width:14,height:14,margin:0,accentColor:'#1d4ed8'}} checked={deductAbsent} onChange={e=>{const c=e.target.checked;setDeductAbsent(c);setLeaveDays((c?attendanceAbsentOnly:0)+(deductLeave?attendanceLeaveOnly:0));}}/>
                Deduct Absent ({attendanceAbsentOnly}d: <span style={{color:'#dc2626'}}>{deductAbsent&&attendanceAbsentOnly>0?`-${money(Math.round(attendanceAbsentOnly*(fixedMonthlySalary/30)))}`:money(0)}</span>)
              </label>
              <label style={{display:'inline-flex',alignItems:'center',gap:6,margin:0,cursor:'pointer',fontWeight:600,color:'#1e3a8a',fontSize:12}}>
                <input type="checkbox" style={{width:14,height:14,margin:0,accentColor:'#1d4ed8'}} checked={deductLeave} onChange={e=>{const c=e.target.checked;setDeductLeave(c);setLeaveDays((deductAbsent?attendanceAbsentOnly:0)+(c?attendanceLeaveOnly:0));}}/>
                Deduct Leave ({attendanceLeaveOnly}d: <span style={{color:'#dc2626'}}>{deductLeave&&attendanceLeaveOnly>0?`-${money(Math.round(attendanceLeaveOnly*(fixedMonthlySalary/30)))}`:money(0)}</span>)
              </label>
            </div>
            <div style={{fontWeight:700,color:'#1e3a8a',whiteSpace:'nowrap'}}>
              Total Cut ({leaveDays}d × {money(fixedMonthlySalary/30)}): <span style={{color:'#dc2626'}}>-{money(leaveDeductionAmount)}</span>
            </div>
          </div>}
          {leaveDeductionMode==='Manual'&&<label>Deduct Amount (Rs.)<input type="number" min="0" value={manualDeduction} onChange={e=>setManualDeduction(Number(e.target.value))}/></label>}
        </>}
        <label>Recover Advance (Rs.)<input type="number" min="0" value={recover} onChange={e=>setRecover(Number(e.target.value))}/></label>
        <label>Round Off (Rs.)<input type="number" min="0" step="0.01" value={roundOffAdjustment} onChange={e=>setRoundOffAdjustment(Math.max(0,Number(e.target.value)||0))}/></label>
        <label>Paying Now (Rs.)<input readOnly value={netPayable.toFixed(2)}/></label>
        <label>Payment Mode<select value={mode} onChange={e=>setMode(e.target.value as 'Cash'|'UPI'|'Bank')}><option>Cash</option><option>UPI</option><option>Bank</option></select></label>
        <label>Payment Date<input type="date" value={payModalDate} onChange={e=>setPayModalDate(e.target.value)}/></label>
        <label>Remarks<input value={payModalRemarks} onChange={e=>setPayModalRemarks(e.target.value)} placeholder="Optional note"/></label>
        <div className="wide" style={{display:'grid',gap:6}}>
          <label>Payment Proof (optional — UPI / Bank screenshot or PDF)
            <input type="file" accept="image/*,.pdf" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{const att=await readAndCompressAttachment(file);setPayProof(att);setPayProofError('');}catch(err){setPayProofError(err instanceof Error?err.message:'Unable to attach payment proof.');}}}/>
          </label>
          {payProof&&<div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',fontSize:12,color:'#15803d',fontWeight:600}}><span>{payProof.name}</span><button type="button" className="outline mini-action" onClick={()=>setSalaryPreviewProof(payProof)}>Preview</button><button type="button" className="outline mini-action" onClick={()=>{setPayProof(null);setPayProofError('');}}>Remove</button></div>}
          {payProofError&&<small role="alert" style={{display:'block',color:'#dc2626'}}>{payProofError}</small>}
        </div>
      </div>
      <label style={{display:'inline-flex',alignItems:'center',gap:8,fontSize:13,color:'#334155',marginTop:10,cursor:'pointer'}}><input type="checkbox" checked={payModalSms} onChange={e=>setPayModalSms(e.target.checked)}/> Open Salary Slip &amp; SMS preview after saving</label>
    </div>
    <div className="form-actions" style={{padding:'12px 20px',borderTop:'1px solid #e2e8f0',margin:0}}>
      <button type="button" className="outline" onClick={cancelPayModal}>Cancel</button>
      <button type="button" className="primary" disabled={totalWork<=0&&safeRecover<=0&&roundOffAdjustment<=0} onClick={paySalary}><Save size={15}/> Save Payment &amp; Generate Slip</button>
    </div>
  </section></div>,document.body)}

  {confirmRecordAgain&&(()=>{const ov=salaryHistory.find(s=>s.employeeId===employeeId&&s.from<=to&&s.to>=from);return <div className="salary-modal-overlay" onClick={()=>setConfirmRecordAgain(false)}><div className="salary-modal" onClick={e=>e.stopPropagation()}><h3><AlertTriangle size={18}/> Overlapping Salary Recorded</h3><p>A salary slip for <strong>{employee.name}</strong> already covers <strong>{ov?`${displayDate(ov.from)} to ${displayDate(ov.to)}`:`${displayDate(from)} to ${displayDate(to)}`}</strong>, which overlaps with <strong>{displayDate(from)} to ${displayDate(to)}</strong>. Recording again may double-pay overlapping days.</p><div className="salary-modal-actions"><button className="outline" onClick={()=>setConfirmRecordAgain(false)}>Cancel</button><button className="danger-btn" onClick={()=>{setConfirmRecordAgain(false);recordSalary()}}>Record anyway</button></div></div></div>;})()}

  {selectedPrintReport&&<PrintPreview onClose={()=>setPrintReportIndex(null)} doc={<div className="tax-doc wage-report-doc"><CompanyPrintHeader company={company}/><h1>{selectedPrintReport.title}</h1><div className="wage-report-meta"><span><b>Employee:</b> {employeeId?employee.name:'All Staff'}</span><span><b>Period:</b> {from} to {to}</span></div><table className="doc-table"><thead><tr>{selectedPrintReport.headers.map(header=><th key={header}>{header}</th>)}</tr></thead><tbody>{selectedPrintReport.rows.map((row,index)=><tr key={index}>{row.map((value,column)=><td key={column}>{value}</td>)}</tr>)}{!selectedPrintReport.rows.length&&<tr><td colSpan={selectedPrintReport.headers.length}>No records found</td></tr>}</tbody></table><SalaryPrintFooter/></div>}/>}

  {showSalaryPrint&&<PrintPreview doc={salaryPreviewPayment?slipDoc(salaryPreviewPayment):salaryDoc} extra={salaryPreviewPayment?<SalarySmsAction payment={salaryPreviewPayment} name={employee.name} phone={employee.mobile} companyName={company.name}/>:<small>Pay &amp; record the salary to enable Send SMS.</small>} onClose={()=>setShowSalaryPrint(false)}/>}

  {showWorkBreakdownPrint&&<PrintPreview doc={workBreakdownDoc} onClose={()=>setShowWorkBreakdownPrint(false)}/>}

  {viewHistory&&<PrintPreview extra={<div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>{viewHistory.proofFile&&<button type="button" className="outline" onClick={()=>setSalaryPreviewProof({name:viewHistory.proofFileName||`${viewHistory.id}-proof`,dataUrl:viewHistory.proofFile!})}><Eye size={14}/> View Proof</button>}<SalarySmsAction payment={viewHistory} name={employees.find(e=>e.id===viewHistory.employeeId)?.name||viewHistory.employeeId} phone={employees.find(e=>e.id===viewHistory.employeeId)?.mobile} companyName={company.name}/></div>} doc={slipDoc(viewHistory as SalaryPayment)} onClose={()=>setViewHistory(null)}/>}
  {viewHistoryBreakdown&&<PrintPreview extra={<SalarySmsAction payment={viewHistoryBreakdown} name={employees.find(e=>e.id===viewHistoryBreakdown.employeeId)?.name||viewHistoryBreakdown.employeeId} phone={employees.find(e=>e.id===viewHistoryBreakdown.employeeId)?.mobile} companyName={company.name}/>} doc={buildWorkBreakdownDoc(viewHistoryBreakdown)} onClose={()=>setViewHistoryBreakdown(null)}/>}
  {salaryPreviewProof&&<AttachmentPreviewModal file={salaryPreviewProof} onClose={()=>setSalaryPreviewProof(null)}/>}

  {viewEntry&&createPortal(<div className="stock-modal-overlay" onClick={()=>setViewEntry(null)}><article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Work entry details</h2><p>{employees.find(e=>e.id===viewEntry.employeeId)?.name||viewEntry.employeeId} • {viewEntry.date}</p></div><button className="outline" onClick={()=>setViewEntry(null)}>Close</button></div><div className="detail-grid"><div><span>Date</span><strong>{viewEntry.date}</strong></div><div><span>Employee</span><strong>{employees.find(e=>e.id===viewEntry.employeeId)?.name||viewEntry.employeeId}</strong></div><div><span>Work type</span><strong>{workTypeCode(viewEntry.workType)} - {viewEntry.workType.name}</strong></div><div><span>Quantity</span><strong>{viewEntry.quantity}</strong></div><div><span>Rate</span><strong>{money(viewEntry.workType.rate)}</strong></div><div><span>Amount</span><strong>{money(viewEntry.amount)}</strong></div><div><span>Remarks</span><strong>{viewEntry.remarks||'-'}</strong></div></div><div className="form-actions"><button className="primary" onClick={()=>setViewEntry(null)}>Close</button></div></article></div>,document.body)}

  {editEntry&&editForm&&createPortal(<div className="stock-modal-overlay"><article className="card measurement-form entry-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit work entry</h2><p>Update the entry for {employees.find(e=>e.id===editEntry.employeeId)?.name||editEntry.employeeId}. Salary totals update on save.</p></div><button className="outline" onClick={()=>{setEditEntry(null);setEditForm(null)}}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={editForm.date} onChange={e=>setEditForm({...editForm,date:e.target.value})}/></label><label>Work type<select disabled={!!editEntry.jobId} value={editForm.workTypeId} onChange={e=>setEditForm({...editForm,workTypeId:e.target.value})}>{workTypes.map(wt=><option value={wt.id} key={wt.id}>{workTypeCode(wt)} - {wt.name} - {money(wt.rate)} / {wt.unit}</option>)}</select></label><label>Quantity<input type="number" min="0" value={editForm.quantity} onChange={e=>setEditForm({...editForm,quantity:Number(e.target.value)})}/></label><label>Rate<div className="readonly-field">{money(editEntry?.rateSnapshot??editWorkType?.rate??0)}</div></label><label>Amount<div className="readonly-field"><strong>{money(editAmount)}</strong></div></label><label className="wide">Remarks<input disabled={!!editEntry.jobId} value={editForm.remarks} onChange={e=>setEditForm({...editForm,remarks:e.target.value})} placeholder="Batch, order, or notes"/></label></div>{editEntry.jobId&&<label>Correction reason<input value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)}/></label>}{workLinkMessage&&<p role="alert">{workLinkMessage}</p>}<div className="form-actions"><button className="outline" onClick={()=>{setEditEntry(null);setEditForm(null)}}>Cancel</button><button className="primary" disabled={!editForm.workTypeId||editForm.quantity<=0} onClick={saveEditedEntry}><Save size={14}/> Update entry</button></div></article></div>,document.body)}

  {deleteEntry&&createPortal(<div className="salary-modal-overlay"><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><Trash2 size={26}/></div><h3>Delete work entry?</h3><p>This permanently removes the work entry for <strong>{employees.find(e=>e.id===deleteEntry.employeeId)?.name||deleteEntry.employeeId}</strong> on <strong>{deleteEntry.date}</strong> — <strong>{workTypeCode(deleteEntry.workType)} - {deleteEntry.workType.name}</strong>, qty <strong>{deleteEntry.quantity}</strong>. Salary totals will update.</p>{deleteEntry.jobId&&<label>Correction reason<input value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)}/></label>}{workLinkMessage&&<p role="alert">{workLinkMessage}</p>}<div className="salary-modal-actions"><button className="outline" onClick={()=>setDeleteEntry(null)}>Cancel</button><button className="danger-btn" onClick={confirmDeleteEntry}><Trash2 size={14}/> Delete entry</button></div></div></div>,document.body)}

  {salaryDeleted&&createPortal(<div className="salary-modal-overlay">
    <div className="salary-modal confirm-dialog" role="dialog" aria-modal="true" aria-label="Salary slip deleted" onClick={e=>e.stopPropagation()}>
      <div className="confirm-icon" style={{background:'#dcfce7',color:'#16a34a'}}><CheckCircle2 size={24}/></div>
      <h3>Salary Slip Deleted</h3>
      <p>Salary slip <strong>{salaryDeleted}</strong> has been permanently deleted from Salary History.</p>
      <div className="salary-modal-actions">
        <button type="button" className="primary" onClick={()=>setSalaryDeleted('')}>OK</button>
      </div>
    </div>
  </div>,document.body)}

  {masterConfirm&&createPortal(<div className="salary-modal-overlay">
    <div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}>
      <div className="confirm-icon"><AlertTriangle size={24}/></div>
      <h3>{masterConfirm.title}</h3>
      <p>{masterConfirm.message}</p>
      <div className="salary-modal-actions">
        <button type="button" className="outline" onClick={()=>setMasterConfirm(null)}>{masterConfirm.onConfirm?'Cancel':'OK'}</button>
        {masterConfirm.onConfirm&&<button type="button" className={masterConfirm.danger?'danger-btn':'primary'} onClick={()=>{const fn=masterConfirm.onConfirm;setMasterConfirm(null);fn?.();}}>{masterConfirm.confirmLabel||'Confirm'}</button>}
      </div>
    </div>
  </div>,document.body)}

  {rateChangeConfirm&&createPortal(<div className="salary-modal-overlay">
    <div className="salary-modal confirm-dialog" style={{maxWidth:500,textAlign:'left'}} onClick={e=>e.stopPropagation()}>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:8}}><div className="confirm-icon" style={{margin:0}}><AlertTriangle size={22}/></div><h3 style={{margin:0}}>Confirm Work Type Rate Change</h3></div>
      <p style={{margin:'6px 0 10px'}}><strong>{workTypeCode(rateChangeConfirm.original)} - {rateChangeConfirm.original.name}</strong>: {money(rateChangeConfirm.original.rate)} → <strong>{money(rateChangeConfirm.clean.rate)}</strong> / {rateChangeConfirm.clean.unit}</p>
      <ul style={{margin:'0 0 12px',paddingLeft:18,fontSize:13,color:'#334155',lineHeight:1.5}}>
        <li><strong>Already paid salaries will NOT be impacted</strong> (saved salary slips and paid work stay at {money(rateChangeConfirm.original.rate)}).</li>
        <li><strong>New work entries</strong> saved from now on will use <strong>{money(rateChangeConfirm.clean.rate)}</strong>.</li>
      </ul>
      {rateChangeConfirm.unpaidCount>0&&<label style={{display:'flex',alignItems:'flex-start',gap:8,padding:'10px 12px',background:'#f8fafc',border:'1px solid #dbeafe',borderRadius:8,fontSize:12.5,color:'#1e3a8a',cursor:'pointer',marginBottom:12}}>
        <input type="checkbox" style={{marginTop:2}} checked={updateUnpaidOnRateChange} onChange={e=>setUpdateUnpaidOnRateChange(e.target.checked)}/>
        <span>Also update <strong>{rateChangeConfirm.unpaidCount}</strong> existing <strong>unpaid</strong> work entr{rateChangeConfirm.unpaidCount===1?'y':'ies'} to <strong>{money(rateChangeConfirm.clean.rate)}</strong> (paid salaries will not be touched).</span>
      </label>}
      <div className="salary-modal-actions">
        <button type="button" className="outline" onClick={()=>setRateChangeConfirm(null)}>Cancel</button>
        <button type="button" className="primary" onClick={()=>{const {id,original,clean,changed}=rateChangeConfirm;setRateChangeConfirm(null);applyWorkTypeSave(id,original,clean,changed,updateUnpaidOnRateChange);}}><Save size={14}/> Confirm &amp; Save Rate</button>
      </div>
    </div>
  </div>,document.body)}

  {workSavedPopup&&createPortal(<div className="stock-modal-overlay bom-modal-overlay" onClick={()=>setWorkSavedPopup(null)}>
    <section className="card measurement-form bom-template-modal" style={{maxWidth:680,width:'94vw'}} role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
      <div className="form-title">
        <div>
          <h3>Work {workSavedPopup.rows.length===1?'Entry':'Entries'} Saved</h3>
          <p>{workSavedPopup.employeeName} · Date: {workSavedPopup.date}</p>
        </div>
        <button type="button" className="bom-modal-close" aria-label="Close saved popup" onClick={()=>setWorkSavedPopup(null)}><X size={18}/></button>
      </div>
      <div style={{padding:'16px 20px'}}>
        <table>
          <thead><tr><th>WORK TYPE</th><th>QTY</th><th>RATE</th><th>AMOUNT</th><th>REMARKS</th></tr></thead>
          <tbody>
            {workSavedPopup.rows.map((r,i)=><tr key={i}><td><strong>{r.workType}</strong></td><td>{r.qty}</td><td>{money(r.rate)}</td><td><strong>{money(r.amount)}</strong></td><td>{r.remarks}</td></tr>)}
          </tbody>
        </table>
        <div className="swps-total-box is-green-box" style={{marginTop:12}}>
          <span>Total Saved: {workSavedPopup.rows.reduce((s,r)=>s+r.qty,0)} pcs ({workSavedPopup.rows.length} {workSavedPopup.rows.length===1?'entry':'entries'})</span>
          <strong>{money(workSavedPopup.rows.reduce((s,r)=>s+r.amount,0))}</strong>
        </div>
        <div className="form-actions" style={{marginTop:14}}>
          <button type="button" className="outline" onClick={()=>{setWorkSavedPopup(null);setWorkSubTab('history');}}>View History</button>
          <button type="button" className="primary" onClick={()=>setWorkSavedPopup(null)}>OK</button>
        </div>
      </div>
    </section>
  </div>,document.body)}

  {viewPrice&&(

    <div className="stock-modal-overlay" onClick={()=>setViewPrice(null)}>

      <article className="card measurement-form detail-modal" onClick={e=>e.stopPropagation()}>

        <div className="form-title">

          <div>

            <h2>Garment Price Details</h2>

            <p>{viewPrice.garmentType} (Size {viewPrice.size}) • {viewPrice.id}</p>

          </div>

          <button className="outline" onClick={()=>setViewPrice(null)}>Close</button>

        </div>

        <div className="detail-grid">

          <div><span>Garment Type</span><strong>{viewPrice.garmentType}</strong></div>

          <div><span>Size</span><strong>{viewPrice.size}</strong></div>

          <div><span>Quality</span><strong>{viewPrice.quality||'Standard'}</strong></div>

          <div><span>Price / Rate</span><strong style={{color:'#047857'}}>{money(viewPrice.price)}</strong></div>

          <div><span>Remarks / Note</span><strong>{viewPrice.remarks||'-'}</strong></div>

          <div><span>Record ID</span><strong>{viewPrice.id}</strong></div>

        </div>

        <div className="form-actions">

          <button

            className="outline"

            onClick={()=>{

              const target=viewPrice;

              setViewPrice(null);

              setEditingPriceId(target.id);

              setEditGarmentPriceDraft({...target});

            }}

          >

            <Pencil size={14}/> Edit Price

          </button>

          <button className="primary" onClick={()=>setViewPrice(null)}>Close</button>

        </div>

      </article>

    </div>

  )}

  {editOt&&createPortal(<div className="stock-modal-overlay" onClick={()=>setEditOt(null)}><article className="card measurement-form entry-modal" onClick={e=>e.stopPropagation()}><div className="form-title"><div><h2>Edit Overtime (OT)</h2><p>{employees.find(e=>e.id===editOt.employeeId)?.name||editOt.employeeId}</p></div><button className="outline" onClick={()=>setEditOt(null)}>Close</button></div><div className="form-grid"><label>Date<input type="date" value={editOt.date} onChange={e=>setEditOt({...editOt,date:e.target.value})}/></label><label>OT Hours<input type="number" min="0.25" step="0.25" value={editOt.hours||''} onChange={e=>{const h=Number(e.target.value)||0;setEditOt({...editOt,hours:h,amount:Math.round(h*editOt.hourlyRate*100)/100});}}/></label><label>Hourly Rate (Rs./hr)<input type="number" min="1" step="1" value={editOt.hourlyRate||''} onChange={e=>{const r=Number(e.target.value)||0;setEditOt({...editOt,hourlyRate:r,amount:Math.round(editOt.hours*r*100)/100});}}/></label><label>OT Amount<div className="readonly-field"><strong>{money(editOt.amount)}</strong></div></label><label className="wide">Remarks<input value={editOt.remarks} onChange={e=>setEditOt({...editOt,remarks:e.target.value})}/></label></div><div className="form-actions"><button className="outline" onClick={()=>setEditOt(null)}>Cancel</button><button className="primary" disabled={editOt.hours<=0||editOt.hourlyRate<=0} onClick={()=>{setOvertimeEntries(cur=>cur.map(row=>row.id===editOt.id?editOt:row));setEditOt(null);}}><Save size={14}/> Update OT</button></div></article></div>,document.body)}

  {deleteOt&&createPortal(<div className="salary-modal-overlay" onClick={()=>setDeleteOt(null)}><div className="salary-modal confirm-dialog" onClick={e=>e.stopPropagation()}><div className="confirm-icon"><Trash2 size={26}/></div><h3>Delete Overtime Entry?</h3><p>Permanently remove <strong>{deleteOt.hours} hrs</strong> ({money(deleteOt.amount)}) on <strong>{displayDate(deleteOt.date)}</strong>?</p><div className="salary-modal-actions"><button className="outline" onClick={()=>setDeleteOt(null)}>Cancel</button><button className="danger-btn" onClick={()=>{setOvertimeEntries(cur=>cur.filter(row=>row.id!==deleteOt.id));setDeleteOt(null);}}><Trash2 size={14}/> Delete</button></div></div></div>,document.body)}

  {workProtectedNotice&&createPortal(<div className="salary-modal-overlay"><div className="salary-modal confirm-dialog" style={{maxWidth:460}} role="dialog" aria-modal="true" aria-label={workProtectedNotice.title} onClick={e=>e.stopPropagation()}><div className="confirm-icon"><AlertTriangle size={24}/></div><h3>{workProtectedNotice.title}</h3><p>{workProtectedNotice.message}</p><div className="salary-modal-actions"><button type="button" className="primary" onClick={()=>setWorkProtectedNotice(null)}>OK</button></div></div></div>,document.body)}

  {salarySmsDraft&&salarySmsTarget&&<SmsComposerModal draft={salarySmsDraft} setDraft={setSalarySmsDraft} onClose={()=>{setSalarySmsDraft(null);setSalarySmsTarget(null);}} onSend={sendExternalSalarySms} sending={salarySmsSending} notice={salarySmsNotice} language={salarySmsLang} onLanguageChange={lang=>{setSalarySmsLang(lang);setSalarySmsDraft({...salarySmsDraft,message:formatSalarySms({employeeName:salarySmsTarget.name,from:salarySmsTarget.from,to:salarySmsTarget.to,gross:salarySmsTarget.gross,recover:salarySmsTarget.recover,roundOffAdjustment:salarySmsTarget.roundOffAdjustment,netPayable:salarySmsTarget.netPayable,mode:salarySmsTarget.mode,companyName:company.name,language:lang})});}}/>}

  </section>

}
